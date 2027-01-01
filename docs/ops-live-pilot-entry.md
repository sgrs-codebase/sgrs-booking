# SGRS Live Pilot Entry

## Pilot scope

`/ops/entry` is a Preview-only entry form for the four approved SGRS accounts. It stores a parallel operational record in the separate Google Sheet `SGRS Ops Portal - Live Pilot Ledger` and allocates new Booking Codes from the shared Registry workbook. It does not write to Sales or Ops source workbooks, the read-only mirror, Airtable, website TourDates, or payment systems.

During the pilot, the existing Excel Sales/Ops process remains the operational source of truth. Sales creates a new pilot booking in the portal first, copies the generated Booking Code into the existing Excel process, then marks whether the records were copied and reconciled. The portal does not automatically reconcile the two systems or reserve seats.

## Data and access

- Pilot fields are generated Booking Code, channel and optional source reference, source category, customer type, operating mode, product (including SGRN Night Tour), Series marker, workflow status, passenger count, date/time, handover fields, generated Tour Code, boat type, canoe allocation, Excel comparison state, and an audit event.
- No passenger name, email, phone, passport, health information, payment information, or free-text customer notes belong in the pilot ledger.
- The pilot-ledger service account writes only to the Live Pilot Ledger and reads the approved mirror. A separate Booking Code Registry service account reads and writes only the Registry workbook. The Sales and Ops source workbooks are unchanged.
- Only `hos@saigonriverstar.com`, `linh.bui@saigonriverstar.com`, `ops.resav@saigonriverstar.com`, and `sales@saigonriverstar.com` are authorized to create or update live pilot records.
- Keep the portal and its API disabled in Production.

## Team procedure

1. Sales creates each new TA/DMC request in the portal. Select the customer code, product, code mode, date, passenger count, and current request status. The portal allocates the next shared Booking Code. Copy that exact code into the Excel Sales/Ops process. Do not make a second code in Excel.
2. Use `New Request` or `Pending` until Sales confirms the booking. Do not hold website seats for an unconfirmed request. Mark `Series` only when Sales has confirmed that classification. Do not infer Series from customer category, group size, or private/charter mode.
3. Update booking status when the Sales decision changes. When the Excel source is updated, mark `Đã nhập Excel`. After a second person compares key booking fields, choose `Đã đối chiếu khớp` or `Cần xử lý lệch`.
4. Ops updates handover, boat code and allocation. When handover is complete, enter handover date, departure time and boat code. The portal generates Tour Code using the approved product/boat/date rule. A confirmed allocation has a maximum configured capacity of 30 passengers for that canoe.
5. Củ Chi No Lunch may be marked Confirmed only when a confirmed Series Booking Code is recorded and the retail boat is different from the Series boat. Củ Chi With Lunch and No Lunch cannot both be Confirmed for retail on the same date.
6. The Website, OTA and QR/POSM channels are currently shown as channel choices, but their bookings do not automatically enter this form. Do not create a second portal record for an order already present in a channel. Keep the source record and wait for the channel import/link flow before adding it here.
7. If a booking is already present in the pilot ledger, edit its existing portal record. Do not create a second record with the same source reference. The same four accounts may edit records; actor aliases are kept in the audit log.

## Known limitations

The pilot ledger is a Google Sheet and does not provide a transactionally locked inventory system. Duplicate and version checks reduce common mistakes, but they do not provide atomic simultaneous slot locking. Staff must continue to use Excel and Ops confirmation for availability decisions. A future system needs a database with unique constraints and transactions before it can govern website slots.

The booking passenger count represents the whole source booking. The `capacityLimit` field represents the configured limit for one canoe. The pilot does not automatically split a large booking over two boats or calculate remaining public seats.

## Preview configuration

Set environment values only in the Vercel Preview environment. Do not put secrets in this repository or chat.

```text
OPS_PORTAL_ENABLED=true
OPS_LIVE_PILOT_ENABLED=true
OPS_LIVE_PILOT_ALLOWED_EMAILS=hos@saigonriverstar.com,linh.bui@saigonriverstar.com,ops.resav@saigonriverstar.com,sales@saigonriverstar.com
OPS_LIVE_PILOT_SHEET_ID=1Z_Su-EW_hPR-WX7qXbWZwPOZfXotTTDvK-gfbMXFDfI
OPS_BOOKING_CODE_REGISTRY_SERVICE_ACCOUNT_EMAIL=sgrs-booking-code-writer@sgrs-booking-integration-2027.iam.gserviceaccount.com
OPS_BOOKING_CODE_REGISTRY_SHEET_ID=1dwGp7rGlmO9r7BwdonRF4yf3Pih9eEqAgeqmNi-5mJA
OPS_BOOKING_CODE_REGISTRY_TAB_ID=1648804714
```

The existing Google OAuth settings must include the four accounts in `OPS_ALLOWED_EMAILS`. The existing Vercel OIDC and Workload Identity Federation configuration must be limited to the Preview deployment. The service-account principal needs `roles/iam.workloadIdentityUser` for that Preview provider and Sheets scope is requested only for short-lived impersonated access.

For this Preview branch, register the exact Google OAuth redirect URI `https://sgrs-booking-git-codex-ops-live-2b48d7-sgrss-projects-d60cb9df.vercel.app/api/ops-auth/callback` and set the same value in `OPS_AUTH_REDIRECT_URI`.

After Preview deploy, verify login and denial for an unlisted account, confirm Registry reads work through the separate service account, validate Booking Code allocation, create and update a non-PII test record, verify the audit row, validate the 30-seat capacity and No Lunch Series checks, and verify no rows changed in the source workbooks, mirror, Airtable, website dates, or payments. A test booking consumes a number in the shared Registry, so use a clearly labeled pilot test only if the team accepts a permanent sequence entry. Do not enable Production.
