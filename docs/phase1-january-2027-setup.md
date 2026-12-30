# SGRS booking funnel · January 2027 setup

## Current project state

The portal code is part of the Next.js repository `sgrs-codebase/sgrs-booking`. The intended test address is the Vercel Preview deployment under `/ops`. Production uses `reservation.saigonriverstar.com`; `/ops` is coded to return 404 on Vercel Production. The new Preview branch is `codex/jan-2027-booking-funnel-preview`. Vercel built commits `87d2485`, `118b939`, and `8ed29ce` successfully. The current Preview route still returns 404 because login configuration and the portal enable flag have not been added.

Before December 30, the Google mirror values were scoped only to the `codex/ops-sync-admin` Preview branch. On December 30, the same four read-only mirror configuration values were added to the `codex/jan-2027-booking-funnel-preview` branch only and loaded in a successful Preview redeployment. The approved test roster is four SGRS staff emails, listed in `docs/ops-access-setup.md`. The latest verified Vercel deployment was commit `8ed29ce`. Commit `40b10cb` contains the approved roster and corrected setup instructions and was pushed after that deployment. Its automatic deployment status has not been checked. OAuth, Airtable credentials, and a database have not been configured. `OPS_PORTAL_ENABLED` remains absent, so `/ops` remains closed.

The local portal reads data on request and holds no persistent copy. The local test build still needs a compatible Node/SWC toolchain. Vercel's Preview build succeeded and TypeScript and ESLint checks passed. Vercel also currently prompts the project account owner to enable two-factor authentication by January 20, 2027. Enable that before adding OAuth or database credentials.

The current deployment can be opened at [SGRS booking funnel Preview](https://sgrs-booking-git-codex-jan-2027-88c9b1-sgrss-projects-d60cb9df.vercel.app/ops). It returns 404 until the Preview portal flag is configured.

## Where each part lives

| Part | Location | What it stores |
|---|---|---|
| Public tour content | Webflow | Product pages, descriptions, images, and Book Now links |
| Public booking app | Vercel project `sgrs-booking` at `reservation.saigonriverstar.com` | Booking UI and current server routes |
| TA/DMC requests | Existing Google Sales workbook | Sales Booking Code, request and confirmation fields, Series classification, and handover state |
| Operations booking data | Existing Google Ops workbooks | Tour Code, departure, canoe, operational pax, and handover outcome |
| Filtered Google mirror | Private Google workbook `SGRS Ops Portal - Booking & Slot Mirror` | Only approved booking and slot fields for read access |
| Current website booking data | Airtable booking base | Orders and TourDates, including the current website slot configuration |
| Portal UI | Vercel Preview `/ops` | No permanent booking data in the current read-only version |
| Technical logs | Vercel Function Runtime Logs | Request, route, status, timing, and sanitized diagnostic event fields. Retention depends on the Vercel plan |
| Future shared slot ledger | Managed PostgreSQL connected to the Vercel project | Booking references, product/date, seat counts, allocation, public state, and audit events. No guest identity or card data |

### Verified mirror headers

On December 30, the Google Drive connector verified the metadata and row 1 headers of the filtered mirror only. It did not read booking rows. The three tabs are `Sales` (`Booking Code`, `Sales Status`, `Customer Category`, `Product Code`, `Booking Mode`, `Pax`, `Departure Date`, `OPE Handover`, `Handover Date`, `Booking Segment`), `Ops Passenger` (`Booking Code`, `Pax Type`, `Customer Category`, `Platform`, `Route`, `Departure Date`, `Tour Code`, `Boat Type`, `Operation Status`), and `Ops Departure` (`Tour Code`, `Booking Code`, `Departure Date`, `Route`, `Total Pax`, `Boat Type`).

### Database choice for the shared slot phase

Use a managed PostgreSQL database provisioned through the Vercel Marketplace. Neon is the preferred first provider to evaluate because it can be connected directly to a Vercel project. PostgreSQL transactions give the ledger one place to serialize seat reservations and prevent two concurrent checkouts from taking the same final seat. Vercel documents PostgreSQL integrations including Neon and describes relational storage for ACID transactions, foreign keys, and structured queries.

The migration draft is in `db/migrations/0001_phase1_inventory_ledger.sql`. It has not been applied. No database was provisioned because that step attaches a provider and billing plan to the SGRS Vercel account. The plan should be checked in the provider setup before any paid resource is created.

The central ledger will become the authority for departure allocations and public capacity after both website checkout and the approved Sales/Ops ingestion flow use it. Airtable can remain a downstream website record during migration, but it must not maintain a separate competing seat counter.

## Login and permissions

### Login flow

1. Staff open the internal Preview URL ending in `/ops`.
2. The portal redirects to Google Workspace OAuth with `openid` and `email` scopes.
3. Google returns a verified email. The portal compares it with `OPS_ALLOWED_EMAILS`.
4. The portal issues an eight-hour, signed, HttpOnly session cookie.
5. The server reads connected sources. Browser code never receives Google service-account credentials, Airtable tokens, database passwords, or raw spreadsheet ranges.

The current code gives every allowlisted account the same read-only access. Role-based screens and write permissions are not yet active. When employee names and emails are supplied, assign one named PIC and one backup to each team function before adding those accounts to the Preview allowlist.

### Team functions and PIC responsibility

| Function | Primary PIC | Backup PIC | Portal access during January test | Work ownership |
|---|---|---|---|---|
| Business owner | SGRS management nominee | Management nominee | Read-only | Approves scope, policy, test entry and exit |
| Sales data PIC | Sales team lead nominee | Sales booking PIC nominee | Read-only | Keeps Sales tracker accurate and resolves request/status/product/date/segment discrepancies |
| Ops allocation PIC | Ops team lead nominee | Departure-control PIC nominee | Read-only | Keeps Ops master accurate, validates Tour Code, canoe, departure and pax, and approves allocation |
| Website PIC | Booking-site owner nominee | Technical backup nominee | Read-only | Owns TourDates/Orders configuration during shadow test and later checkout integration |
| Finance PIC | Finance lead nominee | Finance backup nominee | Read-only | Checks that invoice/payment state remains distinct from booking state |
| Marketing PIC | Digital marketing nominee | Campaign backup nominee | Aggregate view when enabled | Checks UTM and source attribution. Does not open dates or promise unallocated departure inventory |
| System admin | Named SGRS technical owner | Named technical backup | Read-only during January shadow test | Controls deployments, credentials, role allowlist, source mappings, and incident log |

Personal names and role titles have not been supplied. The email roster below is approved for read-only Preview access once the login and source credentials are configured.

The January Preview test roster has been supplied and approved for a common read-only view. Its members are `hos@saigonriverstar.com`, `linh.bui@saigonriverstar.com`, `ops.resav@saigonriverstar.com`, and `sales@saigonriverstar.com`. The current portal has no role-based access. All four users will see the same booking and slot fields. Keep this allowlist in Vercel Preview environment variables, not in source code.

## How the current systems connect

```text
Webflow Book Now
      ↓ tourId and campaign UTM
Vercel booking app ── current Orders and TourDates ── Airtable
      │
      └── future atomic seat claim ── PostgreSQL slot ledger

Sales tracker ── filtered IMPORTRANGE mirror ── Vercel server read
Ops master ───── filtered IMPORTRANGE mirror ── Vercel server read
```

- Webflow sends a customer to the matching booking product. It does not write booking rows directly.
- Sales continues its existing workbook workflow. Its filtered mirror feeds the portal through a Google service account with Viewer access and Vercel Workload Identity Federation.
- Ops continues its existing workbook workflow. Its filtered mirror feeds the portal through the same read-only boundary.
- The website portal adapter reads only selected inventory fields from Airtable `Orders` and `TourDates` using a dedicated read-only token.
- The read-only funnel joins Sales and Ops using Booking Code plus departure date. Website OrderID remains a separate identifier and is not matched by guessing.
- After the shared ledger is provisioned, a scheduled or idempotent ingestion service will import Sales/Ops changes. The website checkout will reserve through the same ledger in a database transaction. Any existing Airtable mirror writes will follow the committed ledger result.
- OTA is outside the January test.

## Credentials and Preview variables

The new Preview branch has the four Google mirror configuration values below, each scoped to `codex/jan-2027-booking-funnel-preview` only. The latest verified Preview deployment loaded those values. Before portal login can work, configure the remaining items in Vercel Preview only.

- `OPS_PORTAL_ENABLED=true`
- `OPS_GOOGLE_CLIENT_ID`
- `OPS_GOOGLE_CLIENT_SECRET`
- `OPS_AUTH_REDIRECT_URI` set to the Preview callback URL `/api/ops-auth/callback`
- `OPS_ALLOWED_EMAILS` set to the approved SGRS staff list
- `OPS_SESSION_SECRET` with a random value of at least 32 characters
- `OPS_AIRTABLE_READ_TOKEN` as a dedicated read-only token limited to Orders and TourDates
- `OPS_AIRTABLE_BASE_ID`

The existing Preview variables for service-account email, WIF audience, and mirror workbook IDs should be verified by variable name and environment. Keep all credentials in Vercel Environment Variables. Do not paste them into chat, Sheets, source code, or a committed `.env` file. Keep Production portal settings disabled.

Before connecting the shared ledger, provision a Preview database branch. Do not run the migration on Production. The schema migration uses source-prefixed references and contains no guest identity fields.

## Data and log handling

### Data in January shadow test

- Original Sales and Ops records stay in their current Google workbooks.
- The mirror contains only approved booking and slot fields.
- The portal fetches Airtable Orders/TourDates fields on the server. It does not save a second copy in the current read-only version.
- Portal page and API responses use `no-store` and do not return raw spreadsheet cell arrays.
- Website guest identity remains in the existing booking system. The funnel does not query guest names, email, phone, passport, health details, or free-text requests.

### Logs

- Vercel runtime logs are for technical diagnostics and are plan-dependent in retention. Keep them free of booking row content, tokens, guest details, and full source responses.
- The PostgreSQL ledger will contain durable `integration_events` and `sync_runs` records. Use source, internal record IDs, event type, result, timestamps, and safe error codes. Do not write guest details into event JSON.
- Retain Preview audit events for at least 90 days during the pilot, then have SGRS approve a production retention period before any automated deletion rule is added.
- Each visible error should carry an `error_id` so an authorized PIC can compare the portal alert with Vercel logs without sharing the underlying source row.

## January 2027 test plan

The first January target is a connected read-only shadow test. A live slot pilot depends on the separate shared ledger and checkout integration being complete.

| Date window | Work | PICs | Exit evidence |
|---|---|---|---|
| Jan 4–8 | Set Preview OAuth, verify allowlist, verify read-only Airtable token, check source connections, record baseline manual workflow | System admin, Sales PIC, Ops PIC, Website PIC | Allowed login works, an unallowed email is rejected, each source reports correct connection state, no source writes occur |
| Jan 11–22 | Ten business days of shadow operation. Sales and Ops use existing forms. PICs reconcile confirmed, cancelled, handed-over, and website records each working day | Sales PIC and Ops PIC, with Website PIC | Every confirmed record in scope is present once, mismatches are listed, refresh delay is measured, no personal data appears in portal output |
| Jan 25–29 | UAT with synthetic cases for Series, separate canoe, meal option, 30-seat limit, status changes, duplicate imports, and source outages | System admin, Ops PIC, Sales PIC, Website PIC | Test evidence and an agreed defect list. Public checkout remains on its current path |
| After UAT | Build and test the shared slot transaction, then run a 14-day CCHL With Lunch pilot on Ops-approved dates | Website PIC, Ops PIC, System admin | Zero oversells, correct idempotency, traceable booking changes, and tested rollback |

If the shared ledger is not provisioned and integrated during January, January results should be reported as source reconciliation and UAT. They should not be reported as proof that automatic slot control is live.

## Daily operating routine during the shadow test

1. Sales enters or updates the booking in the existing tracker and keeps its status current.
2. Ops records the handover and operational allocation in its existing source.
3. The system admin refreshes the portal and checks source health.
4. Sales PIC reviews Sales-only and handover mismatch alerts.
5. Ops PIC reviews Ops-only rows, pax differences, boat allocation and meal-option conditions.
6. Website PIC compares website dates and active website seats with its current booking process.
7. The PIC who owns the source corrects its record. The other team confirms when the cross-source mismatch is resolved.
8. System admin records an incident and deploy/version reference for integration errors. Source values are not manually patched in the portal.

## Rollback and pause rules

- During January shadow test, use the existing Sales, Ops and website procedures as the operating record. The portal does not issue slot updates.
- Before any live pilot, rehearse disabling the integration flag and returning checkout to the current validated path.
- Pause the affected date if a source is stale, a booking is missing or duplicated, a booking exceeds 30 seats, No Lunch lacks an active Series plus separate retail canoe, or both meal options appear for one retail date.
- Resume an affected date only after the source owner corrects the record, the reconciliation passes, and Ops confirms the allocation.

## Current setup checklist

| Item | Current state |
|---|---|
| Vercel project | Existing `sgrs-booking` project and Preview deployment are present |
| `/ops` code | Local implementation is deployed to a Preview branch. The route returns 404 because `OPS_PORTAL_ENABLED` is missing |
| Google mirror connection | Four variables saved for `codex/jan-2027-booking-funnel-preview`; a fresh Preview deployment is pending |
| Portal OAuth | Missing in the Vercel Preview environment. The approved roster is ready for `OPS_ALLOWED_EMAILS` |
| Airtable read-only connection | Missing a dedicated portal token and base ID in the Vercel Preview environment |
| PostgreSQL | No database is connected to the Vercel project |
| Employee role assignments | Functional roles are drafted. Named PICs and staff emails are pending SGRS roster |
| January shadow test | Ready to start after Preview configuration and a successful deployment |
| Public slot automation | Not ready until shared database and atomic checkout/ingestion are implemented |

## Official references

- [Vercel Postgres and Marketplace providers](https://vercel.com/docs/postgres)
- [Vercel storage and relational database guidance](https://vercel.com/docs/storage)
- [Vercel Function Runtime Logs](https://vercel.com/docs/functions/logs)
- [Google OAuth for web server applications](https://developers.google.com/identity/protocols/oauth2/web-server)
