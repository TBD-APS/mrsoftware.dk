using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Boney.Delivery;

internal static class Json
{
    public static readonly JsonSerializerOptions Pretty = new() { WriteIndented = true };
    public static string Text(this JsonNode? node, string key) => node?[key] is JsonValue value && value.TryGetValue<string>(out var text) ? text : "";
    public static long Number(this JsonNode? node, string key) => Integer(node?[key]);
    public static long Integer(JsonNode? node) => node is JsonValue value && value.GetValueKind() == JsonValueKind.Number
        && decimal.TryParse(value.ToJsonString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var number)
        && number == decimal.Truncate(number) && number is >= -9007199254740991 and <= 9007199254740991 ? (long)number : -1;
    public static bool True(this JsonNode? node, string key) => node?[key] is JsonValue value && value.TryGetValue<bool>(out var flag) && flag;
    public static JsonObject Copy(this JsonObject node) => (JsonObject)node.DeepClone();
    public static bool Matches(string value, string pattern) => Regex.IsMatch(value, "\\A(?:" + pattern + ")\\z", RegexOptions.CultureInvariant);
    public static bool Sha(string value) => Matches(value, "[a-f0-9]{40}");
    public static bool Slug(string value) => Matches(value, "[a-z][a-z0-9-]{0,63}");
    public static string Hash(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));
    public static InvalidOperationException Error(string code) => new(code);
    // Known protocol codes only. Provider text, paths, credentials and arbitrary
    // uppercase strings are never diagnostic evidence.
    public static string RefusalCode(Exception error, string fallback) => error.Message is
        "RELEASE_LOCKED" or "RELEASE_RECONCILIATION_REQUIRED" or "RELEASE_RECEIPTS_INVALID"
        or "CANARY_RECOVERY_REFUSED" or "CANARY_WRITER_NOT_STOPPED" or "RELEASE_STORE_IO_FAILED"
        or "OWNER_MERGE_REQUIRED" or "RELEASE_SOURCE_STALE" or "CI_EVIDENCE_INCOMPLETE"
        or "CI_REQUIRED_JOB_NOT_GREEN" or "CI_RUN_NOT_GREEN" or "CI_ATTEMPT_CHANGED"
        or "OBSERVATION_RESUME_INVALID" or "OBSERVATION_ORIGIN_INVALID" or "OBSERVATION_IDENTITY_INVALID"
        or "OBSERVATION_RESUME_REFUSED" or "DELIVERY_REQUIRES_CLEAN_EXACT_SOURCE" or "DELIVERY_SOURCE_INVALID"
        or "PROCESS_FAILED" or "GITHUB_EVIDENCE_INVALID" or "GITHUB_EVIDENCE_PATH_INVALID" or "GITHUB_EVIDENCE_UNAVAILABLE"
        or "GITHUB_EVIDENCE_HTTP_401" or "GITHUB_EVIDENCE_HTTP_403" or "GITHUB_EVIDENCE_HTTP_404"
        or "GITHUB_EVIDENCE_HTTP_429" or "GITHUB_EVIDENCE_HTTP_500" or "GITHUB_EVIDENCE_HTTP_502"
        or "GITHUB_EVIDENCE_HTTP_503" or "GITHUB_EVIDENCE_HTTP_504" ? error.Message : fallback;
    public static JsonObject Object(string text) => JsonNode.Parse(text) as JsonObject ?? throw Error("JSON_OBJECT_REQUIRED");

    public static async Task<string> CommandAsync(string file, IEnumerable<string> args, string directory, string? input = null, CancellationToken cancellationToken = default)
    {
        var start = new ProcessStartInfo(file) { WorkingDirectory = directory, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, UseShellExecute = false };
        foreach (var arg in args) start.ArgumentList.Add(arg);
        using var child = Process.Start(start) ?? throw Error("PROCESS_START_FAILED");
        var output = child.StandardOutput.ReadToEndAsync(cancellationToken);
        var error = child.StandardError.ReadToEndAsync(cancellationToken);
        try
        {
            if (input is not null) await child.StandardInput.WriteAsync(input.AsMemory(), cancellationToken);
            child.StandardInput.Close();
            await child.WaitForExitAsync(cancellationToken);
            await error; // Drain diagnostics without exposing provider output or credentials.
            if (child.ExitCode != 0) throw Error("PROCESS_FAILED");
            return await output;
        }
        finally
        {
            if (!child.HasExited) { child.Kill(entireProcessTree: true); await child.WaitForExitAsync(CancellationToken.None); }
        }
    }
}
