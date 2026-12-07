using System.Text.Json.Nodes;
using System.Text;

namespace Boney.Delivery;

public sealed record ReleaseIdentity(string Product, string Environment, string Revision);
public sealed record ReleaseArguments(ReleaseContext Context, string Environment, JsonObject Target, JsonObject? Candidate = null, JsonObject? Previous = null);
public interface IDeliveryAdapter
{
    Task<JsonObject> PrepareAsync(ReleaseArguments args);
    Task<JsonObject> DeployAsync(ReleaseArguments args);
    Task<JsonObject> ObserveAsync(ReleaseArguments args);
}
public interface IMigrationAdapter { Task<JsonObject> MigrateAsync(ReleaseArguments args); }
public interface IRecoveryAdapter { Task<JsonObject> RecoverAsync(ReleaseArguments args); }
public sealed record ObservationResumeRequest(string Revision, long RunId, long RunAttempt, long ExpectedSequence, string ExpectedReceiptSha256);
public sealed record ObservationResumeArguments(ReleaseContext Context, string Environment, JsonObject Target, JsonObject Receipt, JsonObject Origin);
public interface IObservationResumeAdapter { Task<JsonObject> ResumeObservationAsync(ObservationResumeArguments args); }
public interface IReleaseSession
{
    JsonObject? Load();
    Task<JsonObject> SaveAsync(JsonObject state);
}
public interface IReleaseStore
{
    Task<JsonObject> WithLockAsync(ReleaseIdentity identity, Func<IReleaseSession, Task<JsonObject>> action);
}

public static class ReleasePipeline
{
    // Object ordering cannot change the operator's optimistic receipt guard.
    public static string ReceiptSha256(JsonObject receipt)
    {
        JsonNode? Ordered(JsonNode? node) => node switch {
            JsonObject value => new JsonObject(value.OrderBy(pair => pair.Key, StringComparer.Ordinal).Select(pair => KeyValuePair.Create(pair.Key, Ordered(pair.Value)))),
            JsonArray value => new JsonArray(value.Select(Ordered).ToArray()),
            // Normalize typed values (notably DateTimeOffset) through the same
            // JSON representation as a receipt reopened from durable storage.
            _ => node is null ? null : JsonNode.Parse(node.ToJsonString())
        };
        return Json.Hash(Encoding.UTF8.GetBytes(Ordered(receipt)!.ToJsonString()));
    }

    private static bool PendingObservation(JsonObject value, JsonObject expected)
    {
        if (value.Text("status") != "awaiting-observation") return false;
        if (value.Count != 3 || value.Text("revision") != expected.Text("revision") || value.Text("artifactDigest") != expected["artifact"].Text("digest")) throw Json.Error("OBSERVATION_IDENTITY_INVALID");
        return true;
    }

    // Only the read-only observation adapter is available here: no preparation,
    // migration, deployment or infrastructure recovery can be replayed.
    public static async Task<JsonObject> ResumeObservationAsync(JsonObject input, string environment, ReleaseContext controller,
        ObservationResumeRequest resume, IObservationResumeAdapter adapter, IReleaseStore store, GitHubRequest request)
    {
        var profile = DeliveryProfile.Validate(input);
        if (profile["ci"] is null || profile["environments"]?[environment] is not JsonObject target || target.Text("recovery") != "manual"
            || !Json.Sha(resume.Revision) || resume.RunId <= 0 || resume.RunAttempt <= 0 || resume.ExpectedSequence <= 0
            || !Json.Matches(resume.ExpectedReceiptSha256, "[a-f0-9]{64}")) throw Json.Error("OBSERVATION_RESUME_INVALID");
        var gate = new GitHubReleaseGate(profile);
        await gate.AuthorizeAsync(controller, request);
        var outcome = await store.WithLockAsync(new(profile.Text("product"), environment, resume.Revision), async session =>
        {
            var appendAttempted = false;
            try
            {
                var existing = session.Load() ?? throw Json.Error("OBSERVATION_RESUME_INVALID");
                if (existing.Number("schemaVersion") != 1 || existing.Text("product") != profile.Text("product") || existing.Text("environment") != environment
                    || existing.Text("repository") != profile.Text("repository") || existing.Text("githubEnvironment") != target.Text("githubEnvironment")
                    || existing.Text("revision") != resume.Revision || existing.Number("sequence") != resume.ExpectedSequence
                    || ReceiptSha256(existing) != resume.ExpectedReceiptSha256
                    || !(existing.Text("status") == "awaiting-observation" || existing.Text("status") == "blocked" && existing.Text("failedStage") == "observing" && existing.Text("reason") == "MANUAL_RECOVERY_REQUIRED"))
                    throw Json.Error("OBSERVATION_RESUME_INVALID");
                var candidate = Artifact(existing["candidate"], resume.Revision);
                var origin = await gate.VerifyObservationOriginAsync(controller, existing, resume.RunId, resume.RunAttempt, request);
                var observed = await adapter.ResumeObservationAsync(new(controller, environment, target.Copy(), existing.Copy(), origin.Copy()));
                if (PendingObservation(observed, candidate))
                    return new JsonObject { ["schemaVersion"] = 1, ["status"] = "awaiting-observation", ["storedStatus"] = existing.Text("status"), ["receiptChanged"] = false,
                        ["product"] = profile.Text("product"), ["environment"] = environment, ["revision"] = resume.Revision, ["sequence"] = resume.ExpectedSequence, ["receiptSha256"] = resume.ExpectedReceiptSha256 };
                Observation(observed, candidate);
                // Revalidate both controller and original run immediately before the
                // append. The original receipt and all earlier history stay intact.
                await gate.VerifyObservationOriginAsync(controller, existing, resume.RunId, resume.RunAttempt, request);
                var admission = await gate.AuthorizeAsync(controller, request);
                var next = existing.Copy(); next.Remove("sequence"); next.Remove("recordedAt"); next.Remove("failedStage"); next.Remove("reason");
                next["status"] = "released";
                next["observationReconciliation"] = new JsonObject { ["schemaVersion"] = 1, ["previousSequence"] = resume.ExpectedSequence,
                    ["previousReceiptSha256"] = resume.ExpectedReceiptSha256, ["previousStatus"] = existing.Text("status"),
                    ["controllerAdmission"] = admission, ["origin"] = origin };
                if (observed["evidence"] is JsonObject evidence)
                {
                    if (Encoding.UTF8.GetByteCount(evidence.ToJsonString()) > 65536) throw Json.Error("OBSERVATION_IDENTITY_INVALID");
                    next["observationEvidence"] = evidence.DeepClone();
                }
                try
                {
                    appendAttempted = true;
                    var saved = await session.SaveAsync(next.Copy());
                    if (saved.Number("sequence") != resume.ExpectedSequence + 1 || !next.All(pair => JsonNode.DeepEquals(pair.Value, saved[pair.Key]))) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
                    return saved;
                }
                catch { throw Json.Error("RELEASE_RECONCILIATION_REQUIRED"); }
            }
            catch (Exception error) when (!appendAttempted)
            {
                // Observation has no provider writes. Return normally so the
                // durable store releases its lease, then refuse outside it.
                var code = Json.RefusalCode(error, "OBSERVATION_RESUME_REFUSED");
                return new JsonObject { ["status"] = "observation-refused", ["code"] = code };
            }
        });
        if (outcome.Text("status") == "observation-refused") throw Json.Error(outcome.Text("code"));
        return outcome;
    }
    private static JsonObject Artifact(JsonNode? value, string revision)
    {
        var reference = value?["artifact"].Text("reference") ?? "";
        var digest = value?["artifact"].Text("digest") ?? "";
        if (!Json.Sha(revision) || value.Text("revision") != revision || !Json.Matches(digest, "[a-f0-9]{64}")
            || reference.Length > 400 || !reference.EndsWith($"sha256:{digest}", StringComparison.Ordinal)
            || reference.Any(c => char.IsWhiteSpace(c) || c is '?' or '#')) throw Json.Error("ARTIFACT_IDENTITY_INVALID");
        if (reference.Contains("://", StringComparison.Ordinal) && (!Uri.TryCreate(reference, UriKind.Absolute, out var uri) || uri.Scheme != "https" || uri.UserInfo.Length > 0)) throw Json.Error("ARTIFACT_IDENTITY_INVALID");
        return new JsonObject { ["revision"] = revision, ["artifact"] = value!["artifact"]!.DeepClone() };
    }

    private static void Observation(JsonNode value, JsonObject expected)
    {
        if (!value.True("healthy") || value.Text("revision") != expected.Text("revision") || value.Text("artifactDigest") != expected["artifact"].Text("digest")) throw Json.Error("OBSERVATION_IDENTITY_INVALID");
    }

    public static async Task<JsonObject> ExecuteAsync(JsonObject input, string environment, ReleaseContext context, IDeliveryAdapter adapter, IReleaseStore store, GitHubRequest request)
    {
        var profile = DeliveryProfile.Validate(input);
        if (profile["environments"]?[environment] is not JsonObject target
            || target.Text("migration") != "none" && adapter is not IMigrationAdapter
            || target.Text("recovery") == "automatic" && adapter is not IRecoveryAdapter) throw Json.Error("DELIVERY_ADAPTER_INVALID");
        var gate = new GitHubReleaseGate(profile);
        var identity = new ReleaseIdentity(profile.Text("product"), environment, context.Sha);
        return await store.WithLockAsync(identity, async session =>
        {
            var existing = session.Load();
            if (existing is not null)
            {
                if (existing.Number("schemaVersion") != 1 || existing.Text("status") != "released" || existing.Text("repository") != profile.Text("repository")
                    || existing.Text("product") != identity.Product || existing.Text("environment") != environment || existing.Text("revision") != context.Sha
                    || existing.Text("githubEnvironment") != target.Text("githubEnvironment")) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
                try { Artifact(existing["candidate"], context.Sha); } catch { throw Json.Error("RELEASE_RECONCILIATION_REQUIRED"); }
                await gate.AuthorizeAsync(context, request);
                return existing;
            }
            var stage = "checking"; JsonObject? candidate = null, previous = null;
            var mutationStarted = false; var persistenceFailed = false;
            var state = new JsonObject { ["schemaVersion"] = 1, ["product"] = identity.Product, ["environment"] = environment, ["revision"] = context.Sha,
                ["repository"] = profile.Text("repository"), ["githubEnvironment"] = target.Text("githubEnvironment"), ["status"] = stage };
            async Task<JsonObject> Save(string status, JsonObject? extra = null)
            {
                if (extra is not null) foreach (var (key, value) in extra) state[key] = value?.DeepClone();
                state["status"] = status;
                try
                {
                    var receipt = await session.SaveAsync(state.Copy());
                    if (receipt is null || !state.All(pair => receipt.ContainsKey(pair.Key) && JsonNode.DeepEquals(pair.Value, receipt[pair.Key]))) throw Json.Error("RELEASE_RECEIPT_INVALID");
                    return receipt.Copy();
                }
                catch { persistenceFailed = true; throw Json.Error("RELEASE_RECONCILIATION_REQUIRED"); }
            }
            ReleaseArguments Args() => new(context, environment, target.Copy(), candidate?.Copy(), previous?.Copy());
            try
            {
                await Save("admitted", new JsonObject { ["admission"] = await gate.AuthorizeAsync(context, request) });
                stage = "preparing"; await Save(stage);
                var prepared = await adapter.PrepareAsync(Args());
                candidate = Artifact(prepared, context.Sha);
                if (target.Text("migration") == "expand-contract" && prepared["migration"].Text("compatibility") != "expand-contract") throw Json.Error("MIGRATION_POLICY_REFUSED");
                if (target.Text("recovery") == "automatic")
                {
                    previous = Artifact(prepared["previous"], prepared["previous"].Text("revision"));
                    if (previous.Text("revision") == context.Sha) throw Json.Error("RECOVERY_IDENTITY_INVALID");
                }
                var preparedState = new JsonObject { ["candidate"] = candidate.Copy() };
                if (previous is not null) preparedState["previous"] = previous.Copy();
                await Save("prepared", preparedState);
                if (target.Text("migration") != "none")
                {
                    await gate.AuthorizeAsync(context, request);
                    stage = "migrating"; await Save(stage);
                    var migration = await ((IMigrationAdapter)adapter).MigrateAsync(Args());
                    if (!migration.True("applied") || migration.Text("revision") != context.Sha) throw Json.Error("MIGRATION_NOT_CONFIRMED");
                    await Save("migrated");
                }
                await gate.AuthorizeAsync(context, request);
                stage = "deploying"; await Save(stage); mutationStarted = true;
                var deployed = await adapter.DeployAsync(Args());
                if (deployed.Text("revision") != candidate.Text("revision") || deployed.Text("artifactDigest") != candidate["artifact"].Text("digest")) throw Json.Error("DEPLOYMENT_IDENTITY_INVALID");
                stage = "observing"; await Save(stage);
                var observed = await adapter.ObserveAsync(Args());
                if (target.Text("recovery") == "manual" && PendingObservation(observed, candidate)) return await Save("awaiting-observation");
                Observation(observed, candidate);
                return await Save("released");
            }
            catch
            {
                // A durable write with an uncertain acknowledgement must never cause a second mutation.
                if (persistenceFailed) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
                if (mutationStarted && target.Text("recovery") == "automatic" && previous is not null)
                {
                    await Save("recovering", new JsonObject { ["failedStage"] = stage });
                    try
                    {
                        Observation(await ((IRecoveryAdapter)adapter).RecoverAsync(Args()), previous);
                        return await Save("rolled-back", new JsonObject { ["recoveredRevision"] = previous.Text("revision") });
                    }
                    catch
                    {
                        if (persistenceFailed) throw Json.Error("RELEASE_RECONCILIATION_REQUIRED");
                        return await Save("blocked", new JsonObject { ["reason"] = "RECOVERY_NOT_CONFIRMED" });
                    }
                }
                return await Save("blocked", new JsonObject { ["failedStage"] = stage, ["reason"] = mutationStarted ? "MANUAL_RECOVERY_REQUIRED" : "RELEASE_STEP_FAILED" });
            }
        });
    }
}
