# SGRS portal practice sandbox

## Scope

The practice area is for parallel staff training while the existing Sales and Ops Excel workbooks remain the source of truth. Practice data is stored in a separate Google Sheet named `SGRS Ops Portal - Practice Sandbox`. The service account is a writer on that file only. The Sales/Ops mirror remains read-only for the service account.

The portal writes only synthetic departure records, synthetic booking records and non-guest audit events to the practice workbook. It does not write to Sales, Ops, the mirror workbook, Airtable, website availability, checkout or payment. The Production guard remains in place.

Do not enter guest names, email addresses, phone numbers, passport details, allergy or health information, payment information or real booking codes. Use IDs beginning with `PRACTICE-`.

## Records and rules

Practice Departures records the product, service date, meal option, retail boat, capacity, Series marker and synthetic audit fields. Practice Bookings records the source category, customer category, booking mode, product, date, passenger count and booking status. Audit Log records the practice action with a generic staff alias. Individual staff emails are not written to the workbook.

- Every passenger, including infants, uses one practice seat.
- Capacity is limited to 30 per retail boat.
- Only one retail meal option is allowed per service date.
- No Lunch requires a Confirmed Series record and a different Series boat from the retail boat.
- New Request and Pending do not count against confirmed retail seats.
- Private and Charter requests remain unallocated until Ops allocation. The practice page does not confirm them against a retail SIC departure.
- Practice records are not live inventory. The Google Sheet sandbox cannot guarantee atomic seat allocation under simultaneous writes.

## Parallel test workflow

1. Sales and Ops keep updating their current Excel workbooks using the existing process.
2. Staff use `/ops` to inspect the read-only mirror and `/ops/practice` to create synthetic practice records.
3. Do not copy sandbox IDs into the source workbooks or use sandbox results to confirm a real departure.
4. For a real discrepancy, the data owner corrects the existing source workbook. The portal sandbox is not the correction path.
5. Record usability issues and rule mismatches without adding guest data. Compare the portal’s read-only view with Excel during the test.

## Suggested orientation

Use five working days for orientation and scenario practice. Then continue shadow comparison for ten working days before deciding whether to start a limited operational pilot. The pilot requires a separate shared slot ledger with transactional allocation. The current sandbox is not that ledger.

Practice these cases:

1. Create a CCHL date without Series and add a confirmed retail SIC booking.
2. Create a CCHO date without Series and confirm that the portal rejects it.
3. Create a CCHO date with a synthetic Confirmed Series and distinct boats.
4. Add New Request and Pending records and verify they do not reduce confirmed seats.
5. Add a booking that would exceed 30 seats and verify the save is rejected.
6. Add a Private or Charter request and verify it remains unallocated.
7. Compare the read-only portal rows with Excel and document a discrepancy without editing a source from the portal.

## Preview environment variables

Configure these in the Vercel Preview environment only. Keep the Production values disabled or absent.

- `OPS_PRACTICE_ENABLED=true`
- `OPS_PRACTICE_ALLOWED_EMAILS=hos@saigonriverstar.com,linh.bui@saigonriverstar.com,ops.resav@saigonriverstar.com,sales@saigonriverstar.com`
- `OPS_PRACTICE_SHEET_ID=1--jZMW-ReDXPw1bopJReT8cahx_NZajxZkwhOF3jSkU`

The existing Preview WIF variables and OAuth session configuration are still required. The practice route uses the same service account and WIF provider with the Sheets scope. Google Drive file permission confines write access to the practice workbook. The existing mirror must remain Viewer-only for that service account.

## Stop conditions

Keep the practice area disabled if any of these checks fail:

- The sandbox workbook does not contain the expected four tabs and header row.
- The service account can write to a source workbook or the mirror.
- A practice request changes a live booking, website date, slot or payment.
- A user outside the four approved accounts can enter the practice page or API.
- A capacity validation or the No Lunch Series rule behaves unexpectedly.

The portal is not ready to replace the Excel source process until Sales, Ops and management review the shadow-test results and a transactional live slot ledger is separately approved and implemented.
