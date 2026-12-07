using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json.Nodes;
using System.Xml;
using System.Xml.Linq;

namespace Boney.Delivery;

// An existing private container, authorized with Entra ID. No provisioning, SAS or shared keys.
public sealed class AzureBlobReleaseStore : IReleaseStore, IDisposable
{
    private const int MaximumBytes = 4 * 1024 * 1024;
    private const int MaximumReceipts = 10000;
    private readonly Uri container;
    private readonly Func<CancellationToken, Task<string>> accessToken;
    private readonly HttpClient http;
    public JsonObject? LastFailure { get; private set; }
    private JsonObject? lastResponse;
    internal void AdoptFailure(AzureBlobReleaseStore? other)
    {
        if (other?.LastFailure is { } failure) LastFailure = failure.Copy();
    }

    // A supplied transport/token provider is trusted application code (also used by offline tests).
    public AzureBlobReleaseStore(string containerUrl, Func<CancellationToken, Task<string>> accessToken, HttpMessageHandler? transport = null)
    {
        if (!Uri.TryCreate(containerUrl, UriKind.Absolute, out var uri) || uri.Scheme != "https" || !uri.IsDefaultPort
            || uri.UserInfo.Length != 0 || uri.Query.Length != 0 || uri.Fragment.Length != 0
            || !Json.Matches(uri.Host, "[a-z0-9]{3,24}\\.blob\\.core\\.windows\\.net")
            || !Json.Matches(uri.AbsolutePath, "/[a-z0-9](?:[a-z0-9]|-(?!-)){1,61}[a-z0-9]")) throw Json.Error("AZURE_BLOB_CONTAINER_INVALID");
        container = uri;
        this.accessToken = accessToken;
        http = new HttpClient(transport ?? new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = Timeout.InfiniteTimeSpan };
    }

    public void Dispose() => http.Dispose();

    private sealed record Response(HttpStatusCode Status, string? ETag, string? LeaseId, byte[] Body,
        string Operation, string ProviderCode, string LeaseState, string LeaseStatus);

    private async Task<Response> Send(HttpMethod method, string path = "", string query = "", byte[]? body = null, params (string Name, string Value)[] headers)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(45));
        var operation = query.Contains("comp=lease", StringComparison.Ordinal) ? "lease-" + headers.First(h => h.Name == "x-ms-lease-action").Value
            : query.Contains("comp=list", StringComparison.Ordinal) ? "list-receipts" : method == HttpMethod.Get ? "read-blob" : "write-blob";
        try
        {
            var token = await accessToken(deadline.Token).WaitAsync(deadline.Token);
            if (string.IsNullOrWhiteSpace(token) || token.Length > 32768 || token.Any(char.IsWhiteSpace)) throw Json.Error("AZURE_BLOB_TOKEN_INVALID");
            using var request = new HttpRequestMessage(method, new Uri(container.AbsoluteUri + path + query));
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            request.Headers.Add("x-ms-version", "2023-11-03");
            request.Headers.Add("x-ms-date", DateTimeOffset.UtcNow.ToString("R", System.Globalization.CultureInfo.InvariantCulture));
            request.Headers.Add("x-ms-client-request-id", Guid.NewGuid().ToString());
            foreach (var (name, value) in headers) request.Headers.Add(name, value);
            if (body is not null)
            {
                if (body.Length > MaximumBytes) throw Json.Error("RELEASE_RECEIPT_TOO_LARGE");
                request.Content = new ByteArrayContent(body);
                request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
            }
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, deadline.Token);
            if (response.Content.Headers.ContentLength > MaximumBytes) throw Json.Error("RELEASE_STORE_RESPONSE_TOO_LARGE");
            using var buffer = new MemoryStream();
            await using var stream = await response.Content.ReadAsStreamAsync(deadline.Token);
            var bytes = new byte[8192]; int count;
            while ((count = await stream.ReadAsync(bytes, deadline.Token)) > 0)
            {
                if (buffer.Length + count > MaximumBytes) throw Json.Error("RELEASE_STORE_RESPONSE_TOO_LARGE");
                buffer.Write(bytes, 0, count);
            }
            var lease = response.Headers.TryGetValues("x-ms-lease-id", out var values) ? values.SingleOrDefault() : null;
            string Header(string name) => response.Headers.TryGetValues(name, out var found) ? found.SingleOrDefault() ?? "" : "";
            var code = Header("x-ms-error-code");
            if (code is not ("AuthorizationPermissionMismatch" or "AuthorizationFailure" or "AuthenticationFailed" or "ConditionNotMet" or "LeaseIdMissing" or "LeaseAlreadyPresent" or "LeaseIdMismatchWithBlobOperation" or "BlobAlreadyExists" or "BlobNotFound" or "ContainerNotFound" or "InvalidHeaderValue")) code = "unclassified";
            var state = Header("x-ms-lease-state"); if (state is not ("available" or "leased" or "expired" or "breaking" or "broken")) state = "unknown";
            var status = Header("x-ms-lease-status"); if (status is not ("locked" or "unlocked")) status = "unknown";
            lastResponse = new JsonObject { ["code"] = "RELEASE_RECONCILIATION_REQUIRED", ["operation"] = operation, ["httpStatus"] = (int)response.StatusCode, ["providerCode"] = code };
            return new(response.StatusCode, response.Headers.ETag?.ToString(), lease, buffer.ToArray(), operation, code, state, status);
        }
        // Provider response bodies, URLs, credentials and transport diagnostics never enter receipts/logs.
        catch { LastFailure = new JsonObject { ["code"] = "RELEASE_STORE_IO_FAILED", ["operation"] = operation }; throw Json.Error("RELEASE_STORE_IO_FAILED"); }
    }

    private void Require(Response response, HttpStatusCode status)
    {
        if (response.Status != status)
        {
            LastFailure = new JsonObject { ["code"] = "RELEASE_RECONCILIATION_REQUIRED", ["operation"] = response.Operation, ["httpStatus"] = (int)response.Status, ["providerCode"] = response.ProviderCode };
            throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
        }
    }

    // Read-only: never initializes a lock, acquires a lease or invokes a product adapter.
    public async Task<JsonObject> InspectAsync(string product, string scope, string revision)
    {
        if (!Json.Slug(product) || scope is not ("canary" or "production") || !Json.Sha(revision)) throw Json.Error("RELEASE_IDENTITY_INVALID");
        var environment = scope == "canary" ? "boney-store-check" : "production";
        var response = await Send(HttpMethod.Get, $"/{product}/{environment}/active.lock");
        var report = new JsonObject { ["schemaVersion"] = 1, ["status"] = "store-inspected", ["product"] = product, ["scope"] = scope, ["revision"] = revision };
        if (response.Status == HttpStatusCode.NotFound) report["lock"] = new JsonObject { ["exists"] = false };
        else
        {
            Require(response, HttpStatusCode.OK); var holder = Decode(response);
            if (holder.Number("schemaVersion") != 1 || holder.Text("product") != product || holder.Text("environment") != environment) throw Json.Error("RELEASE_RECEIPTS_INVALID");
            var writer = holder.Text("revision");
            if (writer.Length > 0 && !Json.Sha(writer)) throw Json.Error("RELEASE_RECEIPTS_INVALID");
            var started = holder.Text("startedAt");
            if (started.Length > 0 && !DateTimeOffset.TryParse(started, out _)) throw Json.Error("RELEASE_RECEIPTS_INVALID");
            report["lock"] = new JsonObject { ["exists"] = true, ["etag"] = ETag(response), ["leaseState"] = response.LeaseState, ["leaseStatus"] = response.LeaseStatus, ["writerRevision"] = writer, ["startedAt"] = started };
        }
        var prefix = $"{product}/{environment}/{revision}/";
        var count = await ReceiptCount(prefix);
        var history = new JsonObject { ["count"] = count, ["valid"] = true };
        for (var sequence = 1; sequence <= count; sequence++)
        {
            var latest = await Read("/" + prefix + $"{sequence:D6}.json");
            if (latest.Number("schemaVersion") != 1 || latest.Number("sequence") != sequence || latest.Text("product") != product || latest.Text("environment") != environment || latest.Text("revision") != revision) throw Json.Error("RELEASE_RECEIPTS_INVALID");
            if (sequence != count) continue;
            var state = latest.Text("status");
            history["latestStatus"] = state is "store-verified" or "released" or "prepared" or "blocked" or "deploying" or "observing" or "awaiting-observation" ? state : "unrecognized";
            history["latestReceiptSha256"] = ReleasePipeline.ReceiptSha256(latest);
            // Deliberately omit arbitrary payloads, URLs, credentials and provider diagnostics.
        }
        report["history"] = history; return report;
    }

    // Only the synthetic canary. The CLI supplies fresh GitHub proof of the stopped writer.
    // Production release locks always require separate product/provider reconciliation.
    public async Task<JsonObject> RecoverCanaryAsync(string product, string revision, string expectedETag, JsonObject stoppedWriter)
    {
        if (!Json.Slug(product) || !Json.Sha(revision) || !EntityTagHeaderValue.TryParse(expectedETag, out var tag) || tag.IsWeak || tag.Tag == "*"
            || !stoppedWriter.True("verifiedStopped") || stoppedWriter.Text("sha") != revision || stoppedWriter.Number("runId") <= 0 || stoppedWriter.Number("runAttempt") <= 0) throw Json.Error("CANARY_RECOVERY_REFUSED");
        var before = await InspectAsync(product, "canary", revision); var holder = before["lock"];
        if (!holder.True("exists") || holder.Text("etag") != expectedETag || holder.Text("writerRevision") != revision || holder.Text("leaseState") != "leased" || holder.Text("leaseStatus") != "locked"
            || !DateTimeOffset.TryParse(holder.Text("startedAt"), out var started)
            || !DateTimeOffset.TryParse(stoppedWriter.Text("stepStartedAt"), out var from) || !DateTimeOffset.TryParse(stoppedWriter.Text("stepCompletedAt"), out var until)
            || started < from || started > until) throw Json.Error("CANARY_RECOVERY_REFUSED");
        var audit = new JsonObject { ["schemaVersion"] = 1, ["status"] = "canary-recovery-intent", ["product"] = product, ["revision"] = revision, ["lockETag"] = expectedETag, ["writerRunId"] = stoppedWriter.Number("runId"), ["writerAttempt"] = stoppedWriter.Number("runAttempt"), ["recordedAt"] = DateTimeOffset.UtcNow };
        var auditPrefix = $"/{product}/boney-store-recovery/{revision}/{Guid.NewGuid():N}";
        await WriteNew(auditPrefix + ".intent.json", audit);
        // The workflow also serializes inspection/recovery with all legitimate writers.
        var current = await Send(HttpMethod.Get, $"/{product}/boney-store-check/active.lock"); Require(current, HttpStatusCode.OK);
        if (ETag(current) != expectedETag || !JsonNode.DeepEquals(before["lock"], (await InspectAsync(product, "canary", revision))["lock"])) throw Json.Error("CANARY_RECOVERY_REFUSED");
        var broken = await Send(HttpMethod.Put, $"/{product}/boney-store-check/active.lock", "?comp=lease", headers: [("x-ms-lease-action", "break"), ("x-ms-lease-break-period", "0"), ("If-Match", expectedETag)]);
        Require(broken, HttpStatusCode.Accepted);
        var after = await InspectAsync(product, "canary", revision);
        if (after["lock"].Text("leaseState") != "broken" || after["lock"].Text("leaseStatus") != "unlocked" || after["lock"].Text("etag") != expectedETag) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
        audit["status"] = "canary-recovered"; await WriteNew(auditPrefix + ".completed.json", audit);
        return new JsonObject { ["schemaVersion"] = 1, ["status"] = "canary-recovered", ["product"] = product, ["revision"] = revision, ["writerRunId"] = stoppedWriter.Number("runId"), ["writerAttempt"] = stoppedWriter.Number("runAttempt"), ["receiptsRetained"] = true };
    }

    private static string ETag(Response response)
    {
        if (!EntityTagHeaderValue.TryParse(response.ETag, out var tag) || tag.IsWeak || tag.Tag == "*") throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
        return tag.ToString();
    }

    private static byte[] Encode(JsonObject value) => Encoding.UTF8.GetBytes(value.ToJsonString(Json.Pretty) + "\n");
    private static JsonObject Decode(Response response)
    {
        try { return Json.Object(Encoding.UTF8.GetString(response.Body)); }
        catch { throw Json.Error("RELEASE_RECEIPTS_INVALID"); }
    }

    private async Task<JsonObject> Read(string path, string? etag = null)
    {
        var response = await Send(HttpMethod.Get, path, headers: etag is null ? [] : [("If-Match", etag)]);
        Require(response, HttpStatusCode.OK); ETag(response);
        if (etag is not null && response.ETag != etag) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
        return Decode(response);
    }

    private async Task WriteNew(string path, JsonObject value)
    {
        var response = await Send(HttpMethod.Put, path, body: Encode(value), headers: [("x-ms-blob-type", "BlockBlob"), ("If-None-Match", "*")]);
        Require(response, HttpStatusCode.Created);
        var stored = await Read(path, ETag(response));
        if (!JsonNode.DeepEquals(value, stored)) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
    }

    private async Task<int> ReceiptCount(string prefix)
    {
        var names = new HashSet<string>(StringComparer.Ordinal); var markers = new HashSet<string>(StringComparer.Ordinal); var marker = "";
        do
        {
            if (markers.Count >= 100 || !markers.Add(marker)) throw Json.Error("RELEASE_RECEIPTS_INVALID");
            var query = "?restype=container&comp=list&maxresults=5000&prefix=" + Uri.EscapeDataString(prefix) + "&marker=" + Uri.EscapeDataString(marker);
            var response = await Send(HttpMethod.Get, query: query); Require(response, HttpStatusCode.OK);
            try
            {
                using var reader = XmlReader.Create(new MemoryStream(response.Body), new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = MaximumBytes });
                var root = XDocument.Load(reader).Root;
                if (root?.Name != "EnumerationResults" || root.Elements("Blobs").Count() != 1 || root.Elements("NextMarker").Count() != 1) throw Json.Error("RELEASE_RECEIPTS_INVALID");
                foreach (var blob in root.Element("Blobs")!.Elements())
                {
                    var name = (string?)blob.Element("Name") ?? "";
                    if (blob.Name != "Blob" || blob.Elements("Name").Count() != 1 || !name.StartsWith(prefix, StringComparison.Ordinal)
                        || !Json.Matches(name[prefix.Length..], "[0-9]{6}\\.json") || !names.Add(name) || names.Count > MaximumReceipts) throw Json.Error("RELEASE_RECEIPTS_INVALID");
                }
                marker = root.Element("NextMarker")!.Value;
                if (marker.Length > 4096) throw Json.Error("RELEASE_RECEIPTS_INVALID");
            }
            catch { throw Json.Error("RELEASE_RECEIPTS_INVALID"); }
        } while (marker.Length > 0);
        if (!names.Order(StringComparer.Ordinal).SequenceEqual(Enumerable.Range(1, names.Count).Select(n => $"{prefix}{n:D6}.json"))) throw Json.Error("RELEASE_RECEIPTS_INVALID");
        return names.Count;
    }

    public async Task<JsonObject> WithLockAsync(ReleaseIdentity identity, Func<IReleaseSession, Task<JsonObject>> action)
    {
        if (!Json.Slug(identity.Product) || !Json.Slug(identity.Environment) || !Json.Sha(identity.Revision)) throw Json.Error("RELEASE_IDENTITY_INVALID");
        var scope = $"/{identity.Product}/{identity.Environment}"; var lockPath = scope + "/active.lock";
        var lockState = new JsonObject { ["schemaVersion"] = 1, ["product"] = identity.Product, ["environment"] = identity.Environment };
        // Reuse a retained lock without attempting another initialization write.
        // A missing lock still requires a conditional create: a racing creator
        // must never be overwritten, and only its explicit exists response is safe.
        var presence = await Send(HttpMethod.Get, lockPath);
        if (presence.Status == HttpStatusCode.NotFound)
        {
            var creation = await Send(HttpMethod.Put, lockPath, body: Encode(lockState), headers: [("x-ms-blob-type", "BlockBlob"), ("If-None-Match", "*")]);
            if (creation.Status != HttpStatusCode.PreconditionFailed
                && !(creation.Status == HttpStatusCode.Conflict && creation.ProviderCode == "BlobAlreadyExists")) Require(creation, HttpStatusCode.Created);
        }
        else Require(presence, HttpStatusCode.OK);
        var existing = await Read(lockPath);
        if (existing.Number("schemaVersion") != 1 || existing.Text("product") != identity.Product || existing.Text("environment") != identity.Environment) throw Json.Error("RELEASE_RECEIPTS_INVALID");
        // Infinite, deliberately not expiring: a stalled provider process must never admit a second writer.
        var leaseId = Guid.NewGuid().ToString();
        var acquired = await Send(HttpMethod.Put, lockPath, "?comp=lease", headers: [("x-ms-lease-action", "acquire"), ("x-ms-lease-duration", "-1"), ("x-ms-proposed-lease-id", leaseId)]);
        if (acquired.Status == HttpStatusCode.Conflict) throw Json.Error("RELEASE_LOCKED");
        Require(acquired, HttpStatusCode.Created);
        if (acquired.LeaseId != leaseId) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
        Session? session = null;
        try
        {
            lockState["revision"] = identity.Revision; lockState["startedAt"] = DateTimeOffset.UtcNow;
            var holder = await Send(HttpMethod.Put, lockPath, body: Encode(lockState), headers: [("x-ms-blob-type", "BlockBlob"), ("x-ms-lease-id", leaseId)]);
            Require(holder, HttpStatusCode.Created);
            if (!JsonNode.DeepEquals(lockState, await Read(lockPath, ETag(holder)))) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
            var prefix = $"{identity.Product}/{identity.Environment}/{identity.Revision}/";
            var count = await ReceiptCount(prefix);
            JsonObject? current = count == 0 ? null : await Read("/" + prefix + $"{count:D6}.json");
            if (current is not null && (current.Number("schemaVersion") != 1 || current.Number("sequence") != count
                || current.Text("product") != identity.Product || current.Text("environment") != identity.Environment || current.Text("revision") != identity.Revision)) throw Json.Error("RELEASE_RECEIPTS_INVALID");
            session = new Session(this, identity, lockPath, leaseId, prefix, count, current);
            var result = await action(session);
            session.Close();
            var released = await Send(HttpMethod.Put, lockPath, "?comp=lease", headers: [("x-ms-lease-action", "release"), ("x-ms-lease-id", leaseId)]);
            Require(released, HttpStatusCode.OK);
            return result;
        }
        catch { LastFailure ??= lastResponse?.Copy(); throw Json.Error("RELEASE_RECONCILIATION_REQUIRED"); }
        // On any uncertain outcome, retain the lease. Stop/reconcile the old writer before a manual break.
        finally { session?.Invalidate(); }
    }

    private sealed class Session(AzureBlobReleaseStore store, ReleaseIdentity identity, string lockPath, string leaseId, string prefix, int sequence, JsonObject? current) : IReleaseSession
    {
        private readonly SemaphoreSlim mutex = new(1, 1);
        private volatile bool closed;
        private bool failed;
        public JsonObject? Load() => !closed && !failed ? current?.Copy() : throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
        public void Invalidate() => closed = true;
        public void Close()
        {
            if (!mutex.Wait(0)) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
            try
            {
                if (failed || closed) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
                closed = true;
            }
            finally { mutex.Release(); }
        }
        public async Task<JsonObject> SaveAsync(JsonObject state)
        {
            await mutex.WaitAsync();
            try
            {
                if (closed || failed || state.Number("schemaVersion") != 1 || sequence >= MaximumReceipts) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
                if (state.ContainsKey("product") && state.Text("product") != identity.Product
                    || state.ContainsKey("environment") && state.Text("environment") != identity.Environment
                    || state.ContainsKey("revision") && state.Text("revision") != identity.Revision) throw Json.Error("RELEASE_RECEIPTS_INVALID");
                var receipt = state.Copy(); receipt["product"] = identity.Product; receipt["environment"] = identity.Environment; receipt["revision"] = identity.Revision;
                receipt["sequence"] = sequence + 1; receipt["recordedAt"] = DateTimeOffset.UtcNow;
                var renewed = await store.Send(HttpMethod.Put, lockPath, "?comp=lease", headers: [("x-ms-lease-action", "renew"), ("x-ms-lease-id", leaseId)]);
                store.Require(renewed, HttpStatusCode.OK);
                if (renewed.LeaseId != leaseId) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
                await store.WriteNew("/" + prefix + $"{sequence + 1:D6}.json", receipt);
                sequence++; current = receipt;
                return receipt.Copy();
            }
            catch { failed = true; store.LastFailure ??= store.lastResponse?.Copy(); throw Json.Error("RELEASE_RECONCILIATION_REQUIRED"); }
            finally { mutex.Release(); }
        }
    }
}

public static class ReleaseStores
{
    public static IReleaseStore Open(string location)
    {
        if (string.IsNullOrWhiteSpace(location)) throw Json.Error("DURABLE_RELEASE_STORE_REQUIRED");
        if (location.Contains(':', StringComparison.Ordinal)) return new AzureBlobReleaseStore(location, AzureToken);
        return new FileReleaseStore(location);
    }

    // Explicit, admitted canary: no product adapter, provider mutation or business-data namespace.
    public static async Task<JsonObject> VerifyAsync(IReleaseStore first, IReleaseStore second, string product, string environment, string revision)
    {
        if (!Json.Slug(environment)) throw Json.Error("DELIVERY_ENVIRONMENT_INVALID");
        var identity = new ReleaseIdentity(product, "boney-store-check", revision);
        var nonce = Guid.NewGuid().ToString("N");
        var expected = await first.WithLockAsync(identity, async session =>
        {
            var excluded = false;
            try { await second.WithLockAsync(identity, _ => throw Json.Error("RELEASE_STORE_NOT_EXCLUSIVE")); }
            catch (InvalidOperationException error) when (error.Message == "RELEASE_LOCKED") { excluded = true; }
            if (!excluded) throw Json.Error("RELEASE_STORE_NOT_EXCLUSIVE");
            return await session.SaveAsync(new JsonObject { ["schemaVersion"] = 1, ["status"] = "store-verified", ["testedEnvironment"] = environment, ["probe"] = nonce });
        });
        return await second.WithLockAsync(identity, session =>
        {
            if (!JsonNode.DeepEquals(expected, session.Load())) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
            return Task.FromResult(new JsonObject { ["schemaVersion"] = 1, ["status"] = "store-verified", ["product"] = product, ["environment"] = environment, ["revision"] = revision,
                ["separateClients"] = true, ["exclusiveLock"] = true, ["reopenedReceipt"] = true, ["probe"] = nonce });
        });
    }

    private static async Task<string> AzureToken(CancellationToken cancellationToken)
    {
        // Uses only the workflow's existing az login (normally Azure OIDC); never invokes login itself.
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        deadline.CancelAfter(TimeSpan.FromSeconds(20));
        try
        {
            return (await Json.CommandAsync("az", ["account", "get-access-token", "--resource", "https://storage.azure.com/", "--query", "accessToken", "--output", "tsv", "--only-show-errors"], Environment.CurrentDirectory, cancellationToken: deadline.Token)).Trim();
        }
        catch { throw Json.Error("AZURE_BLOB_TOKEN_REQUIRED"); }
    }
}
