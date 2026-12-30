# SGRS Operations Sync Portal

## Purpose

Create a read-only internal view of departures and sellable capacity across the Sales tracker, Operations booking workbook, and website bookings. OTA is deliberately excluded from phase one and can be added as a separate source later.

The read-only `/ops` reconciliation view does not write to Sales or Operations workbooks, Airtable, TourDates, or payment records. The separate Preview-only `/ops/entry` live pilot form writes only to its own Live Pilot Ledger. Excel Sales/Ops remains the operational source of truth while staff compare both workflows. See `docs/ops-live-pilot-entry.md` for entry procedures and limits.

## URL and release gate

The internal routes are `/ops` for reconciliation and `/ops/entry` for the separate Preview pilot ledger. A hostname such as `ops.saigonriverstar.com` can later be attached to the same deployment if desired. Both routes must remain authenticated and disabled in Production.

## Phase-one data scope

Show only Booking Code, product, booking mode, channel, workflow status, pax count, departure date/time, Tour Code, boat type, and remaining capacity. Exclude passenger name, email, phone, nationality, passport/ID, pickup details, special requests, and payment values.

Google Sheets reads must request only approved columns. Do not read whole passenger rows into the portal server and then hide PII in the UI.

## Current source structure

### Sales workbook

`LEAD TRACKING` has one row per booking/request. Its relevant columns are BKK Code, status, customer category, agent, product code, Tour Information Type, quantity, departure date, OPE Handover, and Handover Date. `Booking Code` is the business reference created by Sales at reservation.

Sales status and OPE handover are separate fields. `New Request` and `Pending` are workflow states and must not occupy a departure unless an explicit, unexpired inventory hold is recorded. `Confirmed` counts as confirmed inventory while still in Sales. After handover, use Operations as the seat-count authority.

The current Type field can be multi-select. Preserve the raw value. Map `Charter/Private` to an exclusive inventory mode and never pool it with SIC. Flag other unknown values instead of defaulting them to SIC. `SIC, FAM` describes SIC plus internal/FAM passengers, which still consume seats.

### Operations workbook

`BOOKING MASTER (Passenger List)` is passenger-level. Its row 4 headers confirm Booking Code, Pax Type, Customer Categories, Platform, Route, Departure date, Tour Code, Boat Type, and Operation Status in the allowlisted columns. Group rows by Booking Code and Tour Code before deriving pax. Count only the approved non-PII fields. Do not use one row as one booking. The workbook ID in the earlier link contained a typo. The accessible workbook was found by exact title and confirmed through its sheet metadata at [the Operations booking master](https://docs.google.com/spreadsheets/d/1aMDmvB2kabKEqk5ybu3CZMCdAkSokUqXILZYJrFS3eY/edit).

`OPE CONTROL & DEPARTURE CONTROL CONTROL` is one row per Tour Code/departure and contains the aggregate Total Pax and boat details. Use it as the departure-level control value and compare it with passenger rows grouped by Tour Code. A mismatch should create a visible reconciliation alert and block public availability for that departure until resolved.

Operations `Operation Status` describes operational readiness, not a Sales booking confirmation. Do not treat a value such as `Ready` as proof that a new request is a confirmed sale.

### Website bookings

Website records come from Airtable. Read only the fields required for inventory, including the website order reference, tour/product, date/time, seat counts, booking status, and payment status. The portal must not expose guest details.

Website checkout currently uses Airtable slot checks and payment holds. Before using the portal to govern availability, replace or coordinate with the existing website slot check so both paths cannot sell the same final seats concurrently. Phase one remains monitoring-only until that atomic shared-slot decision is implemented.

## Inventory rules

- Hard operational ceiling is 30 guests per 36-seat departure. A lower product cap remains effective, including the 16-person Private Luxury limit.
- Do not apply a minimum pax threshold in software. SGRS can decide operationally to run at four guests.
- SIC bookings may share a departure only when product and booking mode match exactly.
- Private, Charter, and Customized departures are exclusive. They cannot be pooled with SIC or with another booking group without an explicit operational rule.
- Củ Chi Half Day with lunch and without lunch are separate products/departure types and may not be mixed on one canoe.
- Củ Chi Half Day No Lunch is publicly bookable only when a matching Series departure is confirmed and active for that date. A `New Request` or `Pending` Series booking must not unlock this option.
- Series guests are usually private and cannot be mixed with retail guests. On a Series date, reserve one boat for the Series booking and one boat for the retail departure. The retail boat can run only one meal option that day, with its own 30-pax capacity.
- With Lunch can run without a Series date when selected for that day's retail boat. No Lunch can be selected only when a confirmed Series departure exists. The website must never expose both retail options for the same date at once.
- The daily sync must reject conflicting source assignments if both meal options are marked open for the same retail date. Until an explicit date-level choice exists, the safe state is closed for both options and surfaced for Ops review.
- Series is a customer/departure segment, separate from product, meal option, channel, and booking mode. Sales now has a `Booking Segment` column with strict `Series` / `Non-series` dropdown values. Rows remain blank until Sales classifies them. The portal must never infer Series from TA/DMC, private booking, group size, or free-text notes.
- Cancelled and completed bookings do not occupy future capacity. An explicit hold counts only until its recorded expiry.
- Every booking should be keyed to a canonical Booking Code. If Sales and Operations both contain the same booking, retain one inventory group and reconcile the handover. Conflicting pax, product, mode, or departure values must be flagged instead of silently combined.
- A missing product or ambiguous mode blocks automatic availability for the affected departure.

## Source refresh and conflict handling

The first delivery can refresh on demand and show a `last synced` timestamp per source. No new rows are written back. Each source is fetched independently so the portal can report partial failure without showing an incomplete departure as fully available.

If Sales and Operations totals disagree, if a booking has no clear product/mode, if a Tour Code maps to two routes/dates, or if the total exceeds capacity, show a reconciliation alert and mark the departure unavailable to website sales. Preserve the source values and require a human correction in the existing source workbook.

## Authentication and deployment requirements

1. The proposed sign-in is Google Workspace OAuth with exact-email allowlisting. The portal never asks staff to enter their Google password into SGRS.
2. OAuth needs a web client ID and secret, callback URL, a random session-signing secret, and a comma-separated allowlist of SGRS email addresses.
3. A separate Google service account needs Viewer access only to the filtered Booking & Slot Mirror workbook and the Sheets read-only OAuth scope. Vercel authenticates through Workload Identity Federation with short-lived OIDC tokens. Do not create or store a long-lived service-account key.
4. Airtable needs a dedicated read-only personal access token with record-read access to the Orders and TourDates tables in the booking base. Do not reuse a broad write token for the portal.
5. Each sheet source is fetched through the approved range list. The dashboard must receive only sanitized booking/slot objects, never raw cell arrays.
6. Enable the portal flag only in a protected preview environment. Verify sign-in for an allowed and a disallowed account, source freshness, data minimization, duplicate detection, and capacity conflicts.
7. Keep the public booking site unchanged until a later, separately tested shared-slot implementation.

## Current implementation status

- Added an isolated inventory policy module and unit tests, including the Series gate and single retail meal-option rule.
- Added the `Booking Segment` column to `LEAD TRACKING` and applied its strict dropdown through the final existing row. No booking rows were changed. The server-side normalizer accepts only the explicit dropdown value.
- Created a separate Drive-private mirror with only approved booking/slot columns. Its three tabs use `IMPORTRANGE` formulas for Sales, Ops Passenger, and Ops Departure. Both original workbooks remain unchanged after the Series field addition.
- Added a server-only Google Sheets reader constrained to the three mirror ranges. The `/api/ops/sources` endpoint uses it for connection-health diagnostics.
- The Google Sheets reader now uses the Vercel OIDC token, Google STS exchange, and short-lived service-account impersonation. No service-account private key is required.
- Added a protected `/ops` route and Google Workspace OAuth start/callback/logout handlers. They fail closed when OAuth config or the email allowlist is missing, and return 404 on Vercel Production even if the enable flag is accidentally set.
- Added a server-only Airtable projection restricted to Orders and TourDates inventory fields, plus a protected source-health endpoint that returns only connection status and row counts.
- Added no Google OAuth, service-account key, or Airtable credentials. Google source ranges resolve through the private mirror. A separate `/cchd-preview` page is gated to Vercel Preview and only reports aggregate CCHL source health. It never opens dates, creates bookings, sends email, or starts payment.
- Added a server-only read-only funnel projection in `lib/ops-funnel.ts`. `/ops` now shows normalized Sales records, Sales ↔ Ops handover matching, Ops-only records, website OrderIDs, website date/slot fields, and CCHL/CCHO Series review status. It does not return raw cell arrays to the page.
- The funnel branch `codex/jan-2027-booking-funnel-preview` was built successfully by Vercel Preview. The `/ops` path remains closed until Preview OAuth and the enable flag are configured.
- The funnel is for reconciliation only. Website slot arithmetic is displayed separately from B2B pax because there is no shared atomic slot ledger or explicit retail canoe allocation in Ops yet. Website OrderID and Sales Booking Code remain separate; no per-order cross-reference is inferred.
- Field-by-field mapping, access boundary, current limitations, and next steps are documented in `docs/phase1-unified-funnel-preview.md`. Shared slot ledger, explicit date-level retail boat/meal allocation, and production enablement remain pending.
- Department roles, operating rules, test scenarios, five-to-six-week test plan, acceptance criteria, and stop conditions are documented in `docs/phase1-deployment-test-and-roles.md`.
- Added `preview/ops-portal-preview.html` as an offline UI walkthrough. Its dates and bookings are labelled demo data and do not come from SGRS systems.
- No booking data is written back to Sales, Operations, Airtable, or the website. The private Google mirror reads only its approved booking/slot columns.
- Added a separate Live Pilot Ledger with booking, departure allocation, and audit tabs. `/ops/entry` is independently feature-flagged and email-allowlisted. It writes only to this ledger and keeps Excel as source of truth. It does not open website availability, handle payment, or offer atomic slot locking. The service account's write permission is limited to this new ledger.
