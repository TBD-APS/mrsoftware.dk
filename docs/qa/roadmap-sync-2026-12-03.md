# Roadmap source reconciliation, 3 December 2026 (SAS-682)

Reviewed against website `45e1ef93b80d222d363f97b35f5a42ff5704fa5e`.
Archive dates are not retirement decisions. No claim has been explicitly retired.
The public copy and all seven stable anchors remain unchanged.

| Public anchor | Disposition | Reviewed evidence |
| --- | --- | --- |
| `search-with-sources` (SAS-415) | Developed; repository source | [Stable section IDs](https://github.com/TBD-APS/mr-saassy/blob/dba5f188d946443ff6c13ca4e4ef52937d417f38/src/MR.SAASy.Core/Retrieval/SectionIds.cs), [retrieval and citation tests](https://github.com/TBD-APS/mr-saassy/blob/dba5f188d946443ff6c13ca4e4ef52937d417f38/tests/MR.SAASy.Core.Tests/RetrievalStackTests.cs) |
| `shipment-links` (SAS-523) | Developed; repository source | [Authorized, revision-checked link storage](https://github.com/TBD-APS/shippy/blob/9518a32252a8a88b78587f959d0478bd2c1b1711/src/Shippy.Api/DocumentLinks.cs), [integration tests](https://github.com/TBD-APS/shippy/blob/9518a32252a8a88b78587f959d0478bd2c1b1711/tests/Shippy.Tests/DocumentLinkTests.cs) |
| `container-tracking` (SAS-532) | Developed; repository source | [JSONCargo integration and default-off boundary](https://github.com/TBD-APS/shippy/blob/9518a32252a8a88b78587f959d0478bd2c1b1711/docs/jsoncargo-tracking.md), [API tests](https://github.com/TBD-APS/shippy/blob/9518a32252a8a88b78587f959d0478bd2c1b1711/tests/Shippy.Tests/JsonCargoTrackingTests.cs) |
| `shipment-carbon-qr` (SAS-516) | Developed; repository source | [Private shipment QR page and calculation limits](https://github.com/TBD-APS/shippy/blob/9518a32252a8a88b78587f959d0478bd2c1b1711/docs/shipment-esg.md), [browser QR verification](https://github.com/TBD-APS/shippy/blob/9518a32252a8a88b78587f959d0478bd2c1b1711/tests/browser/shipment-esg.spec.ts) |
| `tradey-container-tracking` (SAS-531) | Developed; repository source | [Current C#/React integration](https://github.com/TBD-APS/tradey/blob/178873cd3452bb5b04c31d3c4f07aa73b66300eb/docs/jsoncargo-tracking.md), [API tests](https://github.com/TBD-APS/tradey/blob/178873cd3452bb5b04c31d3c4f07aa73b66300eb/platform/backend/tests/Tradey.IntegrationTests/Database/JsonCargoApiTests.cs) |
| `saasy-site-assistant` (SAS-534) | Keep Planned; existing issue source | Reviewed backlog commitment, no completed implementation found. Archiving is not cancellation. |
| `shippy-customer-overview-fields` (SAS-520) | Keep Planned; existing issue source | Reviewed backlog commitment, remaining field agreement; no evidence that the full feature is completed or retired. |

Developed describes implementation, not live activation. Tracking adapters remain
off until separately configured; the QR page does not create a public access grant
or invent a carbon calculation. No external product tests were rerun for this
website change; the linked tests were inspected as implementation evidence.

## Verification and activation boundary

- Both literal guards now use `TBD-APS/mrsoftware.dk`.
- Local sync is read-only unless `--write` is specified. The workflow prepares
  its candidate only in the disposable runner; default manual runs never invoke
  the proposal helper. The helper independently enforces the event/opt-in gate.
- `PUBLIC_ROADMAP_SYNC` enables scheduled reads. The separate
  `PUBLIC_ROADMAP_PROPOSALS` flag must be explicitly true for scheduled writes.
  Manual `propose=true` authorizes only a tested review PR. One open proposal,
  exact main revision, page-only changes and normal owner release are retained.
- An offline render against the 18 remaining current issue states on 3 December
  produced **no public HTML diff**. All five Developed and both Planned rows
  survived, with the same package counts. Raw tracker responses stay outside Git.
- Regression tests cover the seven rows, archived completed/backlog states,
  read-only sync, missing/invalid states, old repository refusal, manual preview,
  scheduled preview, page-only proposal and retry recovery.

The Cloud-served owner preview was checked at 1440 and 390 CSS pixels through
the existing development server on port 7100. `/roadmap/` returned HTTP 200 and
exactly matched the candidate SHA-256
`7df35183fdd20d747ce33044a89381c548547e15d84e107695cd6415b2360f02`.
All 97 feature rows and the seven reviewed stages remained present, with no
horizontal overflow. The regenerated public diff is empty. This is an owner
preview reached through SSH forwarding, not a public release or a GitHub-hosted
workflow run. Scheduled proposals require the separate explicit opt-in; no setting was enabled
by this task. Reading repository variables was refused with HTTP 403 by the
GitHub integration, so their current values are unverified. Keep the proposal
flag unset/false until owner review. This PR does not change repository variables, dispatch a
proposal, merge or deploy. A workflow artifact provides the candidate HTML and
public patch on future changed runs; it is a download, not a hosted website.
