using Boney.Delivery;
using System.Text;

if (args is ["policy"])
{
    Console.InputEncoding = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);
    Console.OutputEncoding = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false);
    Environment.ExitCode = await DeliveryPolicyProtocol.RunAsync(Console.In, Console.Out);
    return;
}

try
{
    var result = await DeliveryCommandLine.RunAsync(args);
    Console.WriteLine(result.ToJsonString());
    if (result["status"]?.GetValue<string>() is "blocked" or "rolled-back") Environment.ExitCode = 1;
}
catch (Exception error)
{
    var code = Json.RefusalCode(error, "DELIVERY_REFUSED");
    Console.Error.WriteLine(code);
    if (args.FirstOrDefault() is "verify-store" or "inspect-store" or "recover-canary-store")
    {
        try { ReferenceRelease.SaveReceipt(".evidence/delivery/command-failure.json", new System.Text.Json.Nodes.JsonObject { ["schemaVersion"] = 1, ["status"] = "store-refused", ["command"] = args[0], ["code"] = code }); }
        catch { /* Reporting cannot hide the original refusal or leak a filesystem exception. */ }
    }
    Environment.ExitCode = 1;
}
