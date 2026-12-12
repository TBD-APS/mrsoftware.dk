# Signing in to backoffice and the dashboard with Authy

`backoffice.mrsoftware.dk` and `dashboard.mrsoftware.dk` sign people in through
[Authy](https://authy.mrsoftware.dk), MR Software's shared login. People sign in
without a password: with Microsoft (and their passkey), or with an email code
when Authy offers that option for the app. Cloudflare Access is no longer part
of either sign-in. Each site is its own Authy app with its own client ID and
cookies; the [dashboard](#the-development-dashboard) section below covers what
differs there.

## How it works

The commercial Worker is the Authy client. It runs the authorization-code flow
with PKCE itself and keeps the tokens in host-only cookies that scripts cannot
read. Pages, the CMS preview frame, private media, downloads and API requests
are therefore all signed in the same way, as they were under Access.

1. A page load without a session goes to `/auth/sign-in`. The Worker stores a
   fresh state, PKCE verifier and the page to return to in a 10-minute cookie,
   and sends the browser to Authy's `/authorize`.
2. Authy returns to the registered callback,
   `https://backoffice.mrsoftware.dk/auth/callback`. The Worker checks the state,
   exchanges the code at Authy's `/token`, checks the access token and sets two
   `__Host-` cookies: the 15-minute access token (`SameSite=Lax`) and the
   12-hour refresh token (`SameSite=Strict`). The browser returns to the page it
   started from.
3. Every private request is checked: the RS256 signature against Authy's
   published keys, the fixed issuer `https://authy.mrsoftware.dk`, the registered
   client as audience and the expiry. The Worker then asks Authy's
   `/introspect` whether the sign-in is still active, so a revoked sign-in stops
   at once. If Authy cannot be reached, the request is refused with 503.
4. The person's email comes from `BACKOFFICE_PEOPLE`, never from the token. A
   valid sign-in for someone not on the list gets "No access to backoffice". The
   CMS can still admit an editor by subject (`CMS_EDITOR_SUBJECTS`,
   `CMS_PUBLISHER_SUBJECTS`); such an editor does not see the Backoffice link.
5. When the access token expires, a script renews it once through
   `POST /auth/refresh` and repeats its request. A browser lock keeps two tabs
   from renewing at the same time. A page load after expiry goes through Authy
   again, which answers at once while the Authy session is alive.
6. **Sign out** (header) clears the cookies and signs out of Authy, and Authy
   signs out of Microsoft. Authy returns to the callback, which shows
   "You are signed out".

Frames, scripts and API clients without a session get 401, never a redirect.
Writes still require a same-origin request with `X-Requested-With: MRSoftware`.
API clients, such as an MCP client, can send an Authy access token for this
client as `Authorization: Bearer`. Compiled page code (`/_astro/`, `/assets/`)
loads without a session; it holds no records.

## Settings

| Setting | Where | Value |
| --- | --- | --- |
| `COMMERCIAL_AUTHY_CLIENT_ID` | Environment variable of `mrsoftware-commercial-production` | Backoffice's client ID from Authy's **Apps** screen. The release writes it to the Worker as `AUTHY_CLIENT_ID`. |
| `COMMERCIAL_BACKOFFICE_PEOPLE` | Environment secret of `mrsoftware-commercial-production` | Comma-separated `<Entra object ID>=<work email>`, at most 50 people, each email once. The release writes it to the Worker as `BACKOFFICE_PEOPLE`. |

These replace `COMMERCIAL_ACCESS_APP_ID`, `COMMERCIAL_ACCESS_ISSUER`,
`COMMERCIAL_ACCESS_AUDIENCE` and `COMMERCIAL_ALLOWED_EMAILS`. The issuer is
fixed in code; no setting can point sign-in at another server, and there is no
test identity switch in production. Release preflight refuses a missing or
malformed setting and checks Authy's published discovery before it uploads.

`CMS_EDITOR_SUBJECTS` and `CMS_PUBLISHER_SUBJECTS` are Authy subjects as well:
the editors' Entra object IDs, not Cloudflare Access subjects.

## Moving an environment from Access to Authy

1. **Register backoffice in Authy.** A bootstrap superadmin opens Authy's
   **Apps** screen and registers `MR Software Backoffice` with the single callback
   `https://backoffice.mrsoftware.dk/auth/callback`. Authy shows the client ID.
   There is no client secret.
2. **Grant access in Authy.** New apps start in managed mode and deny everyone.
   Under **Appadgang**, allow the people who use backoffice. Each needs a
   workforce role (`admin`, `employee` or `agent`) in Authy.
3. **List the people.** Read each person's Entra object ID, for example with
   `az ad user show --id <work email> --query id -o tsv`. Set
   `COMMERCIAL_BACKOFFICE_PEOPLE` and `COMMERCIAL_AUTHY_CLIENT_ID`, and replace
   the CMS subject variables with the editors' object IDs.
4. **Release.** Merge, then start **Release owner-merged commercial app** on
   `main` with `update`. Access still sits in front at this point, so a browser
   passes Access first and then Authy. Check from a fresh browser:
   - opening `/backoffice/` signs in through Authy and returns to the page;
   - a person who is not listed gets "No access to backoffice";
   - **Sign out** ends on "You are signed out";
   - an API request without a session gets 401.
5. **Remove Cloudflare Access.** Only after the check above passes, delete the
   self-hosted Access application for `backoffice.mrsoftware.dk`. Then remove the
   old GitHub settings `COMMERCIAL_ACCESS_APP_ID`, `COMMERCIAL_ACCESS_ISSUER`,
   `COMMERCIAL_ACCESS_AUDIENCE` and `COMMERCIAL_ALLOWED_EMAILS`. Readiness
   accepts the Access login redirect until it is removed and the Authy sign-in
   afterwards.

## The development dashboard

`dashboard.mrsoftware.dk` is served by the company site's Worker (`mrsoftware`).
It uses the same sign-in code with its own Authy app, callback
`https://dashboard.mrsoftware.dk/auth/callback`, and its own cookies
(`__Host-mr-dashboard`, `__Host-mr-dashboard-refresh`,
`__Host-mr-dashboard-login`). The differences from backoffice:

- **Every request on the host is checked**, not only the private
  `/_development/` views, because no Access application sits in front any more.
  The company homepage on that host, its scripts and its styles need a sign-in
  too. Other hostnames are untouched and never ask Authy.
- **Authy decides who may enter.** There is no people list: any active sign-in
  for the dashboard's client ID is admitted, and the dashboard app in Authy is in
  managed mode, so only the people granted access there can get one.
- **No script refresh.** The dashboard has no API; a page load after the
  15-minute token expires goes through Authy again, which answers at once while
  the Authy session is alive. The development frame and its scripts answer 401
  without a session and never redirect inside the frame.
- Sign out at `https://dashboard.mrsoftware.dk/auth/sign-out`.

| Setting | Where | Value |
| --- | --- | --- |
| `DASHBOARD_AUTHY_CLIENT_ID` | Variable of the `mrsoftware-production` environment (or the repository) | The dashboard's client ID from Authy's **Apps** screen. The release writes it to the Worker and stops before any upload when it is missing or not a GUID. |

### Moving the dashboard from Access to Authy

1. **Register the dashboard in Authy** as `MR Software Dashboard` with the single
   callback `https://dashboard.mrsoftware.dk/auth/callback`, and grant access to
   the people who use it.
2. **Set `DASHBOARD_AUTHY_CLIENT_ID`** to the client ID Authy shows. Do this
   before merging: every website release needs it from then on.
3. **Release.** Merge to `main`; **Deploy owner-merged website** releases it. Access
   still sits in front, so a browser passes Access first and then Authy. Check
   from a fresh browser that `https://dashboard.mrsoftware.dk/` signs in through
   Authy, shows the development overview, and that sign-out ends on "You are
   signed out". The release smoke check accepts both the Access redirect and the
   Worker's 401 for `/_development/data.js`.
4. **Remove Cloudflare Access.** Only after that check passes, delete the
   self-hosted Access application for `dashboard.mrsoftware.dk`.

## Rollback

Before Cloudflare Access is removed, roll back by redeploying the previous
commercial version with the previous `ACCESS_*` and `ALLOWED_EMAILS` settings,
or the previous website version for the dashboard. Once an Access application is
gone, rolling back also means creating it again for the exact host with the same
approved people. Neither step changes any data.

## CMS MCP clients

The CMS can use a dedicated Authy OAuth client for `/mcp/cms`. With that client
configured, the endpoint discovers Authy and accepts a Bearer access token
bound to the CMS MCP URL. See the [connector setup](../editorial-cms.md#chatgpt-and-codex-sign-in).
