using System.Text.Json.Nodes;

namespace Boney.Delivery;

public delegate Task<JsonNode> GitHubRequest(string path);
public sealed record ReleaseContext(string Repository, string Ref, string Sha, string Event);

public sealed class GitHubReleaseGate
{
    private readonly JsonObject profile;
    private readonly string repository;
    private readonly string branch;
    private readonly string[] events;
    private readonly string[] ciEvents;
    private readonly long[] mergerIds;

    public GitHubReleaseGate(JsonObject policy)
    {
        profile = DeliveryProfile.Validate(policy);
        repository = profile.Text("repository"); branch = profile.Text("branch");
        events = ((JsonArray)profile["events"]!).Select(n => n!.GetValue<string>()).ToArray();
        ciEvents = ((JsonArray)(profile["ci"]?["events"] ?? profile["events"])!).Select(n => n!.GetValue<string>()).ToArray();
        mergerIds = ((JsonArray)profile["mergerIds"]!).Select(Json.Integer).ToArray();
    }

    private async Task CurrentAsync(GitHubRequest request, string sha)
    {
        var current = await request($"/repos/{repository}/git/ref/heads/{branch}");
        if (current["object"].Text("sha") != sha) throw Json.Error("RELEASE_SOURCE_STALE");
    }

    public async Task<JsonObject> VerifyOwnerMergeAsync(GitHubRequest request, string sha)
    {
        if (!Json.Sha(sha)) throw Json.Error("RELEASE_CONTEXT_INVALID");
        var associated = await request($"/repos/{repository}/commits/{sha}/pulls?per_page=100") as JsonArray;
        if (associated is not { Count: > 0 and < 100 } || associated.Any(pr => pr.Number("number") <= 0)) throw Json.Error("MERGE_EVIDENCE_INCOMPLETE");
        var matches = new List<JsonObject>();
        foreach (var number in associated.Select(pr => pr.Number("number")).Distinct())
        {
            var pr = await request($"/repos/{repository}/pulls/{number}");
            if (!OwnerLanded(pr, number) || pr.Text("merge_commit_sha") != sha) continue;
            var evidence = new JsonObject { ["pullRequest"] = number, ["mergerId"] = pr["merged_by"].Number("id") };
            if (pr["base"].Text("ref") == branch) matches.Add(evidence);
            else if (profile["ci"] is not null && await VerifyStackPrefixAsync(request, pr, sha) is JsonArray prefix)
            {
                evidence["stackNumber"] = pr["stack"].Number("number");
                evidence["stackPullRequests"] = prefix;
                matches.Add(evidence);
            }
        }
        if (matches.Count != 1) throw Json.Error("OWNER_MERGE_REQUIRED");
        return matches[0];
    }

    private bool OwnerLanded(JsonNode? pr, long number) => pr is JsonObject && pr.Number("number") == number &&
        pr.True("merged") && pr.Text("merged_at").Length > 0 && Json.Sha(pr.Text("merge_commit_sha")) &&
        pr["base"] is JsonObject prBase && prBase["repo"] is JsonObject repo && repo.Text("full_name") == repository &&
        pr["merged_by"] is JsonObject merger && mergerIds.Contains(merger.Number("id"));

    // GitHub's PR base is its immediate parent, not the stack's protected target.
    // Accept only a provider-verified, contiguous, owner-merged prefix of squash-shaped commits.
    // Do not infer stacks from branch names, PR text, commit messages, or a stack number alone.
    private async Task<JsonArray?> VerifyStackPrefixAsync(GitHubRequest request, JsonNode top, string sha)
    {
        if (top["stack"] is not JsonObject metadata || metadata["base"] is not JsonObject target ||
            target.Text("ref") != branch || metadata.Number("id") <= 0 ||
            metadata.Number("number") <= 0 || metadata.Number("size") is < 2 or > 25 ||
            metadata.Number("position") < 2 || metadata.Number("position") > metadata.Number("size")) return null;

        var stackNumber = metadata.Number("number");
        var stackId = metadata.Number("id");
        var position = (int)metadata.Number("position");
        var repoId = top["base"]?["repo"].Number("id") ?? -1;
        if (repoId <= 0) return null;
        var stack = await request($"/repos/{repository}/stacks/{stackNumber}");
        if (stack is not JsonObject || stack.Number("id") != stackId || stack.Number("number") != stackNumber ||
            stack["base"] is not JsonObject stackBase || stackBase.Text("ref") != branch ||
            stack["pull_requests"] is not JsonArray members || members.Count != metadata.Number("size") ||
            members.Any(member => member is not JsonObject || member.Number("number") <= 0) ||
            members.Select(member => member.Number("number")).Distinct().Count() != members.Count ||
            members[position - 1].Number("number") != top.Number("number")) return null;

        var result = new JsonArray();
        var landedShas = new HashSet<string>(StringComparer.Ordinal);
        string previousMerge = "", previousHeadRef = branch, previousHeadSha = "";
        static bool SameRef(JsonNode? listed, JsonNode? actual, long repositoryId) =>
            listed is JsonObject && actual is JsonObject &&
            listed.Text("ref").Length > 0 && listed.Text("ref") == actual.Text("ref") &&
            Json.Sha(listed.Text("sha")) && listed.Text("sha") == actual.Text("sha") &&
            listed["repo"] is JsonObject listedRepo && listedRepo.Number("id") == repositoryId &&
            actual["repo"] is JsonObject actualRepo && actualRepo.Number("id") == repositoryId;

        for (var index = 0; index < position; index++)
        {
            var member = members[index]!;
            var number = member.Number("number");
            var pr = index == position - 1 ? top : await request($"/repos/{repository}/pulls/{number}");
            if (!OwnerLanded(pr, number) || member.Text("state") != "closed" || pr.Text("state") != "closed" ||
                pr["stack"] is not JsonObject memberStack || memberStack["base"] is not JsonObject memberTarget ||
                memberTarget.Text("ref") != branch || memberStack.Number("id") != stackId ||
                memberStack.Number("number") != stackNumber || memberStack.Number("size") != members.Count ||
                memberStack.Number("position") != index + 1 ||
                !SameRef(member["base"], pr["base"], repoId) || !SameRef(member["head"], pr["head"], repoId) ||
                pr["base"].Text("ref") != previousHeadRef ||
                (index > 0 && pr["base"].Text("sha") != previousHeadSha)) return null;

            var merged = pr.Text("merge_commit_sha");
            if (!landedShas.Add(merged)) return null;
            var commit = await request($"/repos/{repository}/git/commits/{merged}");
            if (commit is not JsonObject || commit.Text("sha") != merged ||
                commit["parents"] is not JsonArray { Count: 1 } parents ||
                parents[0] is not JsonObject parent || !Json.Sha(parent.Text("sha")) ||
                (index > 0 && parent.Text("sha") != previousMerge)) return null;

            result.Add(number);
            previousMerge = merged;
            previousHeadRef = pr["head"].Text("ref");
            previousHeadSha = pr["head"].Text("sha");
        }
        return previousMerge == sha ? result : null;
    }

    public async Task<JsonObject> AuthorizeAsync(ReleaseContext context, GitHubRequest request)
    {
        if (context.Repository != repository || context.Ref != $"refs/heads/{branch}" || !Json.Sha(context.Sha) || !events.Contains(context.Event)) throw Json.Error("RELEASE_CONTEXT_INVALID");
        await CurrentAsync(request, context.Sha);
        var result = await VerifyOwnerMergeAsync(request, context.Sha);
        await CurrentAsync(request, context.Sha);
        result["repository"] = repository; result["sha"] = context.Sha;
        if (profile["ci"] is not null) result["ciRunId"] = (await ResolveEvidenceAsync(request, context.Sha)).Number("runId");
        return result;
    }

    public async Task<JsonObject> VerifyObservationOriginAsync(ReleaseContext controller, JsonObject receipt, long runId, long attempt, GitHubRequest request)
    {
        await AuthorizeAsync(controller, request); // Current source remains mandatory.
        var sha = receipt.Text("revision");
        if (!Json.Sha(sha) || runId <= 0 || attempt <= 0 || profile["ci"] is null) throw Json.Error("OBSERVATION_ORIGIN_INVALID");
        var owner = await VerifyOwnerMergeAsync(request, sha);
        if (receipt["admission"].Text("sha") != sha || receipt["admission"].Text("repository") != repository
            || receipt["admission"].Number("pullRequest") != owner.Number("pullRequest") || receipt["admission"].Number("mergerId") != owner.Number("mergerId")) throw Json.Error("OBSERVATION_ORIGIN_INVALID");
        if (sha != controller.Sha)
        {
            var comparison = await request($"/repos/{repository}/compare/{sha}...{controller.Sha}");
            if (comparison.Text("status") != "ahead" || comparison["merge_base_commit"].Text("sha") != sha) throw Json.Error("OBSERVATION_ORIGIN_INVALID");
        }
        // Historical target qualification is separate from controller admission.
        // It cannot make a stale SHA pass the ordinary release gate.
        var discovered = ChooseRun(await CollectionAsync(request, $"/repos/{repository}{WorkflowRunsPath(sha)}", "workflow_runs", 20), sha);
        if (discovered.State != "success" || discovered.Run.Number("id") != receipt["admission"].Number("ciRunId")) throw Json.Error("CI_RUN_NOT_GREEN");
        var ci = await request($"/repos/{repository}/actions/runs/{discovered.Run.Number("id")}");
        var ciJobs = await CollectionAsync(request, $"/repos/{repository}/actions/runs/{ci.Number("id")}/attempts/{ci.Number("run_attempt")}/jobs?per_page=100", "jobs", 100, true);
        if (ci.Number("run_attempt") != discovered.Run.Number("run_attempt")) throw Json.Error("CI_ATTEMPT_CHANGED");
        ValidateEvidence(sha, sha, ci.AsObject(), ciJobs);
        async Task<JsonNode> OriginRun()
        {
            var run = await request($"/repos/{repository}/actions/runs/{runId}");
            var conclusion = receipt.Text("status") == "blocked" ? "failure" : "success";
            if (run.Number("id") != runId || run.Number("run_attempt") != attempt || run.Text("head_sha") != sha || run.Text("head_branch") != branch
                || run.Text("path") != ".github/workflows/release.yml" || run.Text("event") != "workflow_dispatch" || run.Text("status") != "completed" || run.Text("conclusion") != conclusion
                || !mergerIds.Contains(run["actor"].Number("id")) || run["triggering_actor"].Number("id") != run["actor"].Number("id")) throw Json.Error("OBSERVATION_ORIGIN_INVALID");
            return run;
        }
        var origin = await OriginRun();
        var jobs = await CollectionAsync(request, $"/repos/{repository}/actions/runs/{runId}/attempts/{attempt}/jobs?per_page=100", "jobs", 100, true);
        var release = jobs.Where(job => job.Text("name") == "release").ToArray();
        if (release.Length != 1 || jobs.Any(job => job.Text("status") != "completed" || job.Number("run_id") != runId || job.Number("run_attempt") != attempt || job.Text("head_sha") != sha)
            || release[0].Text("conclusion") != origin.Text("conclusion") || release[0]?["steps"] is not JsonArray steps || steps.Any(step => step.Text("status") != "completed")) throw Json.Error("OBSERVATION_ORIGIN_INVALID");
        var artifacts = await CollectionAsync(request, $"/repos/{repository}/actions/runs/{runId}/artifacts?per_page=100", "artifacts", 100, true);
        var matches = artifacts.Where(item => item.Text("name") == $"release-evidence-{runId}-{attempt}").ToArray();
        if (matches.Length != 1 || matches[0].True("expired") || matches[0]?["expired"]?.GetValue<bool>() != false
            || matches[0].Number("size_in_bytes") is <= 0 or > 2097152 || !Json.Matches(matches[0].Text("digest"), "sha256:[a-f0-9]{64}")
            || matches[0]?["workflow_run"].Text("head_sha") != sha || matches[0]?["workflow_run"].Number("id") != runId) throw Json.Error("OBSERVATION_ORIGIN_INVALID");
        await OriginRun();
        await CurrentAsync(request, controller.Sha);
        return new JsonObject { ["schemaVersion"] = 1, ["revision"] = sha, ["runId"] = runId, ["runAttempt"] = attempt,
            ["artifactId"] = matches[0].Number("id"), ["artifactDigest"] = matches[0].Text("digest"), ["ciRunId"] = ci.Number("id") };
    }

    public async Task<JsonObject> VerifyStoppedCanaryAsync(GitHubRequest request, string sha, long runId, long attempt)
    {
        if (!Json.Sha(sha) || runId <= 0 || attempt <= 0) throw Json.Error("CANARY_WRITER_NOT_STOPPED");
        await VerifyOwnerMergeAsync(request, sha);
        async Task<JsonNode> Load()
        {
            var run = await request($"/repos/{repository}/actions/runs/{runId}");
            if (run.Number("id") != runId || run.Number("run_attempt") != attempt || run.Text("head_sha") != sha || run.Text("head_branch") != branch
                || run.Text("path") != ".github/workflows/release.yml" || run.Text("event") != "workflow_dispatch"
                || run.Text("status") != "completed" || run.Text("conclusion") != "failure"
                || !mergerIds.Contains(run["actor"].Number("id")) || run["triggering_actor"].Number("id") != run["actor"].Number("id")) throw Json.Error("CANARY_WRITER_NOT_STOPPED");
            return run;
        }
        await Load();
        var jobs = await CollectionAsync(request, $"/repos/{repository}/actions/runs/{runId}/attempts/{attempt}/jobs?per_page=100", "jobs", 100, true);
        if (jobs is not { Count: 1 } || jobs[0] is not JsonObject job || job.Number("id") <= 0 || job.Number("run_id") != runId || job.Number("run_attempt") != attempt
            || job.Text("head_sha") != sha || job.Text("name") != "release" || job.Text("status") != "completed" || job.Text("conclusion") != "failure"
            || job["steps"] is not JsonArray steps || steps.Any(step => step.Text("status") != "completed")) throw Json.Error("CANARY_WRITER_NOT_STOPPED");
        var probes = steps.Where(step => step.Text("name") == "Verify the durable release store without releasing" && step.Text("conclusion") == "failure").ToArray();
        var adapters = steps.Where(step => step.Text("name") == "Run the C# product adapter with a durable release store" && step.Text("conclusion") == "skipped").ToArray();
        if (probes.Length != 1 || adapters.Length != 1 || !DateTimeOffset.TryParse(probes[0].Text("started_at"), out var started)
            || !DateTimeOffset.TryParse(probes[0].Text("completed_at"), out var completed) || completed < started) throw Json.Error("CANARY_WRITER_NOT_STOPPED");
        await Load(); // A newer attempt invalidates the operator's earlier observation.
        return new JsonObject { ["verifiedStopped"] = true, ["sha"] = sha, ["runId"] = runId, ["runAttempt"] = attempt, ["stepStartedAt"] = started.ToString("O"), ["stepCompletedAt"] = completed.ToString("O") };
    }

    private string Workflow => profile["ci"].Text("workflow");
    public string WorkflowRunsPath(string sha) => $"/actions/workflows/{Workflow}/runs?branch={Uri.EscapeDataString(branch)}&head_sha={sha}&per_page=20";

    private void Canonical(JsonNode? run)
    {
        if (run.Text("path") != $".github/workflows/{Workflow}" || run.Number("id") <= 0 || run.Number("run_attempt") <= 0) throw Json.Error("CI_RUN_IDENTITY_INVALID");
    }

    public (string State, JsonObject? Run) ChooseRun(JsonArray runs, string sha)
    {
        if (!Json.Sha(sha) || Workflow.Length == 0) throw Json.Error("CI_POLICY_INVALID");
        var matching = runs.OfType<JsonObject>().Where(run => run.Text("head_sha") == sha && run.Text("head_branch") == branch && ciEvents.Contains(run.Text("event")) && run.Text("path") == $".github/workflows/{Workflow}").ToList();
        foreach (var item in matching) Canonical(item);
        var latest = matching.OrderByDescending(run => run.Number("id")).ThenByDescending(run => run.Number("run_attempt")).FirstOrDefault();
        if (latest is null) return ("missing", null);
        if (latest.Text("status") == "completed" && latest.Text("conclusion") == "success") return ("success", latest);
        if (new[] { "queued", "in_progress", "waiting", "requested", "pending" }.Contains(latest.Text("status"))) return ("pending", null);
        return ("failed", latest);
    }

    public JsonObject ValidateEvidence(string sha, string mainSha, JsonObject run, JsonArray jobs)
    {
        if (!Json.Sha(sha) || mainSha != sha) throw Json.Error("RELEASE_SOURCE_STALE");
        Canonical(run);
        if (run.Text("head_sha") != sha || run.Text("head_branch") != branch || !ciEvents.Contains(run.Text("event")) || run.Text("status") != "completed" || run.Text("conclusion") != "success") throw Json.Error("CI_RUN_NOT_GREEN");
        var ids = new HashSet<long>();
        foreach (var job in jobs)
            if (job.Number("id") <= 0 || !ids.Add(job.Number("id")) || job.Number("run_id") != run.Number("id") || job.Number("run_attempt") != run.Number("run_attempt") || job.Text("head_sha") != sha) throw Json.Error("CI_JOB_IDENTITY_INVALID");
        var gates = new List<JsonNode>();
        foreach (var name in (JsonArray)profile["ci"]!["requiredJobs"]!)
        {
            var found = jobs.Where(job => job.Text("name") == name!.GetValue<string>()).ToArray();
            if (found.Length != 1 || found[0].Text("status") != "completed" || found[0].Text("conclusion") != "success") throw Json.Error("CI_REQUIRED_JOB_NOT_GREEN");
            gates.Add(found[0]!);
        }
        return new JsonObject { ["sha"] = sha, ["runId"] = run.Number("id"), ["runUrl"] = run.Text("html_url"), ["gateId"] = gates[0].Number("id"), ["gateUrl"] = gates[0].Text("html_url") };
    }

    private static async Task<JsonArray> CollectionAsync(GitHubRequest request, string path, string field, int size, bool explicitFirst = false)
    {
        var items = new JsonArray(); var ids = new HashSet<long>(); long? total = null;
        for (var page = 1; page <= (int)Math.Ceiling(1000d / size); page++)
        {
            var response = await request(page == 1 && !explicitFirst ? path : $"{path}&page={page}");
            var count = response.Number("total_count");
            if (count is < 0 or > 1000 || total is not null && total != count || response[field] is not JsonArray entries || entries.Count != Math.Min(size, count - items.Count)) throw Json.Error("CI_EVIDENCE_INCOMPLETE");
            total = count;
            foreach (var item in entries)
            {
                if (item.Number("id") <= 0 || !ids.Add(item.Number("id"))) throw Json.Error("CI_EVIDENCE_IDENTITY_INVALID");
                items.Add(item!.DeepClone());
            }
            if (items.Count == total) return items;
        }
        throw Json.Error("CI_EVIDENCE_INCOMPLETE");
    }

    public async Task<JsonObject> ResolveEvidenceAsync(GitHubRequest request, string sha, long ciRunId = 0, int waitSeconds = 0, int pollSeconds = 45, CancellationToken cancellationToken = default)
    {
        if (!Json.Sha(sha) || ciRunId < 0 || waitSeconds < 0 || pollSeconds <= 0 || Workflow.Length == 0) throw Json.Error("CI_REQUEST_INVALID");
        var deadline = DateTimeOffset.UtcNow.AddSeconds(waitSeconds);
        async Task<(string State, JsonObject? Run)> Discover() => ChooseRun(await CollectionAsync(request, $"/repos/{repository}{WorkflowRunsPath(sha)}", "workflow_runs", 20), sha);
        async Task<JsonObject> Load(long id)
        {
            var run = await request($"/repos/{repository}/actions/runs/{id}") as JsonObject ?? throw Json.Error("CI_RUN_IDENTITY_INVALID");
            Canonical(run);
            if (run.Number("id") != id) throw Json.Error("CI_RUN_IDENTITY_INVALID");
            return run;
        }
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            await CurrentAsync(request, sha); await VerifyOwnerMergeAsync(request, sha);
            var discovered = await Discover();
            if (discovered.State == "success")
            {
                var selected = discovered.Run!;
                if (ciRunId != 0 && selected.Number("id") != ciRunId) throw Json.Error("CI_RUN_NOT_LATEST");
                var run = await Load(selected.Number("id"));
                if (run.Number("run_attempt") != selected.Number("run_attempt")) throw Json.Error("CI_ATTEMPT_CHANGED");
                var jobs = await CollectionAsync(request, $"/repos/{repository}/actions/runs/{run.Number("id")}/attempts/{run.Number("run_attempt")}/jobs?per_page=100", "jobs", 100, true);
                ValidateEvidence(sha, sha, run, jobs);
                var evidence = ValidateEvidence(sha, sha, await Load(run.Number("id")), jobs);
                var latest = await Discover();
                if (latest.State != "success" || latest.Run.Number("id") != run.Number("id") || latest.Run.Number("run_attempt") != run.Number("run_attempt")) throw Json.Error("CI_ATTEMPT_CHANGED");
                await CurrentAsync(request, sha);
                return evidence;
            }
            if (discovered.State == "failed") throw Json.Error("CI_RUN_NOT_GREEN");
            var remaining = deadline - DateTimeOffset.UtcNow;
            if (remaining <= TimeSpan.Zero) throw Json.Error("CI_WAIT_EXPIRED");
            await Task.Delay(TimeSpan.FromSeconds(Math.Min(Math.Min(pollSeconds, 60), remaining.TotalSeconds)), cancellationToken);
        }
    }
}
