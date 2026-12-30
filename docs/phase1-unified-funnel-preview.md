# SGRS unified booking funnel · Phase 1 Preview

## What this preview does

`/ops` reads the approved booking/slot projection from Sales, Operations, and the current website booking source. It creates a server-side, read-only reconciliation view for staff. It does not change a Sales or Ops form, open dates, write to Airtable, create bookings, or start payment.

The page is only enabled when `OPS_PORTAL_ENABLED=true`, Google Workspace auth is configured, and the request is not running on Vercel Production. Source reads are no-store and use the exact mirror ranges in `lib/ops-source-range-policy.ts`.

## Platform map

| Platform | Current role | Read/write in this preview | Data passed to funnel |
| --- | --- | --- | --- |
| Webflow | Public tour pages and Book Now links | No change | Stable tour link context only; no booking record |
| Vercel booking app | Product, date selection, checkout flow | No change from funnel | Not read directly by the dashboard |
| Airtable `Orders` | Current website booking records | Read only | OrderID, TourID, date/time, passenger seat counts, booking/payment status, creation time |
| Airtable `TourDates` | Current website date/slot configuration | Read only | TourID, date/time, configured capacity |
| Sales tracker | TA/DMC and other Sales requests/bookings | Read through filtered mirror | Booking Code, status, category, product, mode, pax, date, handover markers, Booking Segment |
| Operations mirror | Operational departure and passenger control | Read through filtered mirror | Booking Code, Tour Code, date, route, total pax, boat type, approved passenger classification fields |
| OTA | Later phase | Not connected | No OTA reads or writes |

## Field-level mapping and joins

| Funnel field | Sales mirror | Operations mirror | Website source | Rule |
| --- | --- | --- | --- | --- |
| Business reference | `Booking Code` | `Booking Code` | `OrderID` | Sales and Ops join by Booking Code plus normalized departure date. Website OrderID stays distinct. |
| Product | `Product Code` | Route/Tour Code for reconciliation | `TourID` | CCHL/CCHO are mapped to their website TourIDs. Unknown website products remain unmapped. |
| Booking mode | `Booking Mode` | Not inferred from Ops status | Not applicable | Ambiguous/private values stay visible for review; never default to SIC. |
| Customer segment | `Customer Category` | Approved classification only | Direct website is B2C | TA/DMC, Corporate, Overseas Agent → B2B; Khách lẻ → B2C; OTA and Concierge/Affiliates → B2B2C. |
| Series | `Booking Segment` | Not inferred | Not applicable | Only explicit `Series` or `Non-series` is valid. Do not infer from agent, pax, or booking mode. |
| Workflow status | `Sales Status` | `Operation Status` is not a sales confirmation | booking/payment status | New Request and Pending are requests; they do not hold seats. Confirmed is Sales authority before handover; Ops departure total is authority after handover. |
| Pax | Sales `Pax` | Departure `Total Pax`, checked against passenger rows | Adults + Children + Infants | Every traveller uses one seat. The operations value is used after valid handover. Differences are surfaced. |
| Departure | Sales `Departure Date` | Departure Control date | `TravelDate` + `DepartureTime` | Dates are normalized for matching; invalid/month-only Sales requests remain visible as raw request values and do not open inventory. |
| Boat and operational ref | Not authoritative | `Tour Code`, `Boat Type` | Not currently mapped | Ops-only rows and unmatched handovers are flagged. |
| Website slot | Not applicable | No retail allocation field is present | `TourDates.total_slots` minus active website-order seats | This is website-only arithmetic. It is not total remaining capacity after Sales/Ops demand. |

## Reconciliation rules shown in `/ops`

1. A Sales request in New Request or Pending is visible but does not occupy inventory.
2. A confirmed Sales booking remains Sales-authoritative until its OPE handover is complete.
3. After handover, match Ops on Booking Code and departure date. Use Ops Total Pax and compare it with the Sales value.
4. Missing Ops after handover, duplicate Ops matches, Ops rows without Sales, and mismatched pax are marked for review.
5. Cancelled and completed Sales rows are excluded from the active funnel view.
6. Website orders are shown as their own source. They are not silently assigned a Sales Booking Code.
7. Website capacity and active web seats are shown separately from B2B pax. The view does not calculate a combined available-seat number.
8. CCHO/No Lunch can display that a confirmed Series date exists. That is not sufficient to open sales: a separate retail canoe and its meal option still need explicit Ops allocation.
9. One retail canoe can have only one meal option for the date, and operational capacity remains capped at 30. This read-only page does not enforce or mutate either allocation.

## Privacy and access

- Google reads use a short-lived Vercel OIDC → Google STS → service-account flow and Sheets read-only scope.
- Google reads are restricted to the three exact ranges in the private mirror. No original passenger workbook is queried by the funnel.
- Airtable requests only inventory fields; the projection does not include passenger names, email, phone, nationality, passport/ID, pickup details, or free-text requests.
- The portal API is behind exact-email Google Workspace OAuth and returns private, no-store responses.
- The portal and its auth handlers return 404 on Vercel Production even if the enable flag is set accidentally.
- The dashboard displays identifiers and booking/slot fields to the allowlisted internal user. Do not publish screenshots or export its HTML as a public asset.

## What is not automated yet

- There is no single transactional inventory ledger. A read-only dashboard cannot prevent the website and Sales/Ops from concurrently assigning the same seat.
- There is no date-level Ops field for retail canoe allocation, meal option, or public-sale authorization. A confirmed Series booking alone cannot safely publish CCHO availability.
- Sales Booking Code and website OrderID are different references. Direct B2C website orders are separate bookings; when an order must be associated with a Sales request (for example an agent-assisted online checkout), that link needs an explicit, auditable cross-reference.
- The existing Airtable `TourDates` configuration and checkout logic remain the website's authority until a replacement is designed, migrated, and tested for atomic seat holds.
- OTA is intentionally out of scope for this phase.

## Recommended next implementation sequence

1. Review the read-only `/ops` reconciliation view with Sales and Ops using non-production Preview access.
2. Define a canonical funnel identifier that is source-prefixed (`SALES:<Booking Code>` or `WEB:<OrderID>`) and a separate optional cross-reference record. This avoids rewriting existing Sales/Ops forms or pretending independent bookings share an ID.
3. Add an explicit Ops departure allocation record: product/meal option, boat, date/time, retail-vs-Series assignment, 30-seat ceiling, and release approval. Keep the existing Sales/Ops sheets unchanged; capture the new control data in a separately approved integration surface.
4. Provision a Preview PostgreSQL database through the Vercel Marketplace after confirming provider and billing plan. The current recommendation is Neon. Apply the local draft schema only to Preview.
5. Add idempotent ingestion and audit history. Both checkout and operational allocation must claim/release seats through the same atomic service before any public availability is automated.
6. Reconcile edge cases, then run a separately scoped Preview write test. Production remains a distinct later decision.

## Current implementation

- Added server-side read-only aggregation in `lib/ops-funnel.ts`.
- `/ops` shows source health, workflow counts, Sales/Ops linkage exceptions, website orders, and CCHL/CCHO website dates.
- The page refreshes by re-reading each source; it does not use a persistent cache for booking details.
- TypeScript and ESLint validation have passed for the funnel and portal page.
- No data source was written during this implementation.
