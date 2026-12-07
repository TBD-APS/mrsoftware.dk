using System.Diagnostics;

if (args is not ["prepare" or "deploy" or "observe"]) return 1;

var start = new ProcessStartInfo("node") { RedirectStandardInput = true, UseShellExecute = false };
start.ArgumentList.Add("tools/release/commercial-adapter.mjs");
start.ArgumentList.Add(args[0]);
using var adapter = Process.Start(start) ?? throw new InvalidOperationException("Cannot start the commercial adapter");
await adapter.StandardInput.WriteAsync(await Console.In.ReadToEndAsync());
adapter.StandardInput.Close();
await adapter.WaitForExitAsync();
return adapter.ExitCode;
