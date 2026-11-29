# Private sales assistant: follow-up action

[SAS-683](https://linear.app/workslip/issue/SAS-683) follows the
[private sales voice design](../superpowers/specs/2026-11-23-lead-finder-voice-assistant-design.md).
The agent is a dedicated, private Danish ElevenLabs sales agent, not the
public Content Creator. CVR is not needed to update an existing opportunity.

## Action contract

Configure the ElevenLabs agent with the blocking **client** tool
`set_follow_up`. Its only required parameter is `date`, a string:
`YYYY-MM-DD`, “i dag”, “i morgen”, or “på” and a Danish weekday. Relative
dates use Europe/Copenhagen. The same weekday means the next occurrence.
Ask for clarification instead of guessing when the phrase is ambiguous.
The tool reports the exact date as a proposal. The selected opportunity and
its revision are captured by the browser and cannot be supplied by the model.

The browser card shows the current opportunity and proposed date. Ask the
operator to press **Bekræft dato**. A spoken “yes” cannot save in this version.
Rejection, leaving the opportunity or ending the session cancels an unsaved
proposal. No other tool or external communication is available. The existing
Access session authenticates the save; the endpoint changes only the date,
blocks stale revisions and closed opportunities, and atomically audits
the actor and assistant source. Reload after conflicts or uncertain saves.

## Activation is separate

The stock commercial release adds no provider credentials, flags or Durable
Object bindings. It does not display the voice panel and refuses voice sessions.
Only use a new private agent configured with Danish, the single client tool,
a pinned supported model/version and a **provider-enforced 120-second maximum**.
Use a dedicated server key scoped for conversation tokens and ensure the account
cannot route unrestricted traffic around this admission. Approve data handling
and a conservative all-in upper bound including model charges before testing
with a real agent. Do not export lead customer data or notes to the provider for
this action. The operator’s spoken audio is processed by ElevenLabs.

An approved activation change must provision a SQLite Durable Object for
`SalesVoiceBudget`, bind it as `SALES_VOICE_BUDGET` in the commercial Worker
and preserve that binding/migration in the owner-approved release workflow.
Configure `SALES_VOICE_API_KEY` server-side, `SALES_VOICE_AGENT_ID`,
`SALES_VOICE_AGENT_VERSION`, and `SALES_VOICE_MONTHLY_USD`.
`SALES_VOICE_REVIEWED_POLICY` uses Boney’s `agentId`, `versionId`,
`maxSessionUsd`, `openingBalanceUsd`, `openingMonth`, `evidenceUrl`,
and `validUntil` fields. Use the actual opening spend and a dated review;
do not copy budget values from tests. Until reconciliation is implemented, the
ledger holds the full worst-case reservation per issued call, which can stop
calls earlier than the provider invoice would. Uncertain token admission fails
closed; investigate before reopening. Do not enable
`SALES_ASSISTANT_ACTIONS_ENABLED` before the private route, price policy and
provider settings are verified.

Run the repository gates. Before live release, exercise clarification, reject,
confirm, reload, the Today queue, and budget refusal in isolated data. Then verify
one Danish microphone session with the real private agent and approved policy;
do not use real customer data for the initial verification.

## Isolated production ledger rollout

The owner-protected commercial workflow supports a default-off `voice_mode`.
The first `configured` update additionally selects `provision_voice_ledger` to
create the route-less `mrsoftware-sales-voice-ledger` Worker and its SQLite
namespace. Its credential comes from Key Vault's `elevenlabs-backoffice-api-key`.
The commercial Worker gets only a cross-Worker Durable Object binding and the
reviewed settings, not the provider key or a namespace migration. Its normal
version rollback can therefore remove the capability without deleting ledger
state. Do not retry provisioning after an uncertain result. Inspect the
isolated Worker and use `configured` without provisioning after verifying it.

Before selecting `configured`, set the agent and immutable version, plus a
reviewed `SALES_VOICE_REVIEWED_POLICY` in the protected environment. It must use
the actual opening spend and UTC period, and a verified all-in worst-case
session cost under the approved USD 50 cap; model output and duration settings
alone do not establish a billable USD bound. The initial deployment confirms
the private Danish agent's 120-second limit and response limit using a GET; it
does not mint a token. No fixture price or opening value is production evidence.
Select `off` to publish without voice; it does not delete persisted holds.

All callers use one durable ledger. The current pilot conservatively retains
each full reservation, including unresolved holds across UTC month boundaries.
Do not reset or discard pending calls; establish provider-cost reconciliation
before routine use. Until then run only the approved synthetic acceptance,
not customer conversations. Note the agreed click-to-confirm write behavior.

### Metered model broker (SAS-683)

The private sales ledger can now rehearse a controlled model callback. The same
SQLite ledger admits the pinned ElevenLabs session and reserves each inference
before invoking Workers AI. The callback accepts only the broker secret and a
conversation identifier attached to a live reservation. Exhausted budget does
not call a paid model. The model sees only the fixed follow-up proposal schema;
it cannot select a record, change a field, or commit anything. The existing
signed-in confirmation and audit path still owns the write.

This broker has **no public route**. The protected release still rejects
`workers-ai-v1` and does not provision a model binding or callback credential.
Do not enable voice using the earlier native-model pin. Before enabling the
controlled mode, configure a protected ingress and distinct secret, read back
a private candidate with a 120-second limit and no paid fallback, verify actual
voice terms and model accounting, and test actual ElevenLabs tool call and
result frames with the existing browser before changing the serving pin. Only
then verify one Danish follow-up on a demo opportunity, including the stored
date, audit event and Today readback.
