using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

[assembly: System.Runtime.CompilerServices.InternalsVisibleTo("Boney.Delivery.Tests")]

namespace Boney.Delivery;

public static class DeliveryCommandLine
{
    public static async Task<JsonObject> RunAsync(string[] args)
    {
        if (args is ["verify-snapshot", var snapshot]) return DeliverySnapshot.Verify(snapshot);
        var root = Environment.CurrentDirectory;
        VerifyRuntimeSnapshot();
        if (args is ["export", var target, var revision]) { await DeliverySnapshot.ExportAsync(target, revision); return DeliverySnapshot.Verify(target); }
        if (args is ["validate-profile", var file]) return DeliveryProfile.Load(file);
        if (args.Length == 0 || (args.Length - 1) % 2 != 0) throw Json.Error("DELIVERY_USAGE");
        var options = new Dictionary<string, string>(StringComparer.Ordinal);
        for (var i = 1; i < args.Length; i += 2)
            if (!args[i].StartsWith("--", StringComparison.Ordinal) || string.IsNullOrEmpty(args[i + 1]) || !options.TryAdd(args[i], args[i + 1])) throw Json.Error("DELIVERY_USAGE");
        string Required(string name) => options.TryGetValue(name, out var value) ? value : throw Json.Error("DELIVERY_USAGE");
        void Only(params string[] names) { if (options.Keys.Any(key => !names.Contains(key))) throw Json.Error("DELIVERY_USAGE"); }
        switch (args[0])
        {
            case "publish": Only("--out"); return await ReferenceRelease.PublishAsync(root, options.GetValueOrDefault("--out"));
            case "verify-package": Only("--package", "--revision"); return ReferenceRelease.VerifyPackage(Required("--package"), Required("--revision"));
            case "observe":
                Only("--url", "--revision", "--out"); var observation = await ReferenceRelease.ObserveAsync(Required("--url"), Required("--revision"));
                if (options.TryGetValue("--out", out var output)) ReferenceRelease.SaveReceipt(output, observation); return observation;
            case "container-proof": Only("--revision", "--image", "--package", "--temporary"); return await ReferenceRelease.ContainerProofAsync(Required("--revision"), Required("--image"), Required("--package"), Required("--temporary"));
            case "admit": case "run": case "verify-store": case "inspect-store": case "recover-canary-store": case "resume-observation":
                if (args[0] == "resume-observation") Only("--profile", "--revision", "--adapter", "--environment", "--store", "--receipt", "--target-revision", "--origin-run", "--origin-attempt", "--expected-sequence", "--expected-receipt-sha256");
                else if (args[0] is "inspect-store" or "recover-canary-store") Only("--profile", "--revision", "--environment", "--store", "--receipt", "--target-revision", "--scope", "--expected-lock-etag", "--writer-run", "--writer-attempt");
                else Only("--profile", "--revision", "--adapter", "--environment", "--store", "--receipt");
                var sha = Required("--revision");
                var paths = args[0] is "run" or "resume-observation" ? new[] { Required("--profile"), Required("--adapter") } : [Required("--profile")];
                var tracked = await TrackedSources.RequireAsync(sha, paths);
                var profile = DeliveryProfile.Load(tracked[0]);
                var context = new ReleaseContext(Environment.GetEnvironmentVariable("GITHUB_REPOSITORY") ?? "", Environment.GetEnvironmentVariable("GITHUB_REF") ?? "", sha, Environment.GetEnvironmentVariable("GITHUB_EVENT_NAME") ?? "");
                using (var http = GitHubClient())
                {
                    Task<JsonNode> Request(string path) => RequestAsync(http, path);
                    var admission = await new GitHubReleaseGate(profile).AuthorizeAsync(context, Request);
                    if (args[0] == "admit") return admission;
                    var store = Required("--store"); if (string.IsNullOrWhiteSpace(store)) throw Json.Error("DURABLE_RELEASE_STORE_REQUIRED");
                    var environment = Required("--environment"); var receipt = Required("--receipt");
                    await TrackedSources.RequireAsync(sha, paths);
                    var releaseStore = ReleaseStores.Open(store);
                    try
                    {
                        if (args[0] is "inspect-store" or "recover-canary-store")
                        {
                            if (profile["environments"]?[environment] is not JsonObject || releaseStore is not AzureBlobReleaseStore blob) throw Json.Error("STORE_DIAGNOSTICS_UNAVAILABLE");
                            JsonObject report;
                            var inspectedRevision = Required("--target-revision");
                            if (args[0] == "inspect-store") report = await blob.InspectAsync(profile.Text("product"), Required("--scope"), inspectedRevision);
                            else
                            {
                                if (Required("--scope") != "canary" || !long.TryParse(Required("--writer-run"), out var runId) || !long.TryParse(Required("--writer-attempt"), out var attempt)) throw Json.Error("CANARY_RECOVERY_REFUSED");
                                var stopped = await new GitHubReleaseGate(profile).VerifyStoppedCanaryAsync(Request, inspectedRevision, runId, attempt);
                                await new GitHubReleaseGate(profile).AuthorizeAsync(context, Request);
                                report = await blob.RecoverCanaryAsync(profile.Text("product"), inspectedRevision, Required("--expected-lock-etag"), stopped);
                            }
                            ReferenceRelease.SaveReceipt(receipt, report); return report;
                        }
                        if (args[0] == "verify-store")
                        {
                            if (profile["environments"]?[environment] is not JsonObject) throw Json.Error("DELIVERY_ENVIRONMENT_INVALID");
                            var otherStore = ReleaseStores.Open(store);
                            try
                            {
                                var proof = await ReleaseStores.VerifyAsync(releaseStore, otherStore, profile.Text("product"), environment, sha);
                                ReferenceRelease.SaveReceipt(receipt, proof); return proof;
                            }
                            catch
                            {
                                if (releaseStore is AzureBlobReleaseStore first) first.AdoptFailure(otherStore as AzureBlobReleaseStore);
                                throw;
                            }
                            finally { (otherStore as IDisposable)?.Dispose(); }
                        }
                        JsonObject result;
                        if (args[0] == "resume-observation")
                        {
                            long Positive(string key) => Json.Matches(Required(key), "[1-9][0-9]{0,15}") && long.TryParse(Required(key), out var number) ? number : throw Json.Error("DELIVERY_USAGE");
                            var resume = new ObservationResumeRequest(Required("--target-revision"), Positive("--origin-run"), Positive("--origin-attempt"), Positive("--expected-sequence"), Required("--expected-receipt-sha256"));
                            result = await ReleasePipeline.ResumeObservationAsync(profile, environment, context, resume, new CSharpProcessAdapter(tracked[1]), releaseStore, Request);
                        }
                        else result = await ReleasePipeline.ExecuteAsync(profile, environment, context, new CSharpProcessAdapter(tracked[1]), releaseStore, Request);
                        ReferenceRelease.SaveReceipt(receipt, result); return result;
                    }
                    catch (Exception error)
                    {
                        var report = new JsonObject { ["schemaVersion"] = 1, ["status"] = "store-refused", ["product"] = profile.Text("product"), ["revision"] = sha,
                            ["diagnostic"] = releaseStore is AzureBlobReleaseStore blob ? blob.LastFailure?.Copy() ?? new JsonObject { ["code"] = Json.RefusalCode(error, "RELEASE_RECONCILIATION_REQUIRED") } : new JsonObject { ["code"] = Json.RefusalCode(error, "RELEASE_RECONCILIATION_REQUIRED") } };
                        ReferenceRelease.SaveReceipt(receipt, report); throw;
                    }
                    finally { (releaseStore as IDisposable)?.Dispose(); }
                }
            default: throw Json.Error("DELIVERY_USAGE");
        }
    }

    internal static void VerifyRuntimeSnapshot()
    {
        var sourceDirectory = FindSourceDirectory(Environment.CurrentDirectory);
        if (File.Exists(Path.Combine(sourceDirectory, "boney.lock.json"))) DeliverySnapshot.Verify(sourceDirectory);
    }

    private static string FindSourceDirectory(string root)
    {
        if (File.Exists(Path.Combine(root, "boney.lock.json"))) return root;
        // An exported build may be invoked from any working directory, including through a symlink.
        var build = new DirectoryInfo(AppContext.BaseDirectory);
        while (build is not null) { if (File.Exists(Path.Combine(build.FullName, "Boney.Delivery.csproj"))) return build.FullName; build = build.Parent; }
        return root;
    }
    private static HttpClient GitHubClient()
    {
        var token = Environment.GetEnvironmentVariable("GITHUB_TOKEN") ?? Environment.GetEnvironmentVariable("GH_TOKEN");
        if (string.IsNullOrEmpty(token)) throw Json.Error("GITHUB_READ_TOKEN_REQUIRED");
        var http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { BaseAddress = new Uri("https://api.github.com"), Timeout = TimeSpan.FromSeconds(15) };
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        http.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json"); http.DefaultRequestHeaders.Add("X-GitHub-Api-Version", "2022-11-28"); http.DefaultRequestHeaders.UserAgent.ParseAdd("Boney.Delivery/1"); return http;
    }
    internal static async Task<JsonNode> RequestAsync(HttpClient client, string path)
    {
        // GitHub's canonical immutable comparison has a literal triple-dot
        // separator. Exempt only that separator, never a repository segment,
        // traversal, malformed SHA, suffix, query or caller-controlled URL.
        var comparison = Regex.Match(path, "\\A(/repos/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/compare/[a-f0-9]{40})\\.\\.\\.([a-f0-9]{40})\\z", RegexOptions.CultureInvariant);
        var checkedPath = comparison.Success ? comparison.Groups[1].Value + "/" + comparison.Groups[2].Value : path;
        if (!path.StartsWith("/repos/", StringComparison.Ordinal) || checkedPath.Contains("..", StringComparison.Ordinal) || path.Any(c => c is '\r' or '\n')) throw Json.Error("GITHUB_EVIDENCE_PATH_INVALID");
        HttpResponseMessage response;
        try { response = await client.GetAsync(path, HttpCompletionOption.ResponseHeadersRead); }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException) { throw Json.Error("GITHUB_EVIDENCE_UNAVAILABLE"); }
        using var responseLifetime = response;
        if (!response.IsSuccessStatusCode) throw Json.Error($"GITHUB_EVIDENCE_HTTP_{(int)response.StatusCode}");
        await response.Content.LoadIntoBufferAsync(4 * 1024 * 1024);
        return JsonNode.Parse(await response.Content.ReadAsStringAsync()) ?? throw Json.Error("GITHUB_EVIDENCE_INVALID");
    }

}
