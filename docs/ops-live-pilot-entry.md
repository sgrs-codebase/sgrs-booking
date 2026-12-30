# SGRS Live Pilot Entry

## Pilot scope

`/ops/entry` is a Preview-only entry form for the four approved SGRS accounts. It stores a parallel operational record in the separate Google Sheet `SGRS Ops Portal - Live Pilot Ledger`. It does not write to Sales or Ops source workbooks, the read-only mirror, Airtable, website TourDates, or payment systems.

During the pilot, the existing Excel Sales/Ops process remains the operational source of truth. A staff member records the same booking through the portal, follows the existing Excel process, and updates the portal's Excel comparison state as the records are copied and checked. The portal does not automatically reconcile the two systems or reserve seats.

## Data and access

- Pilot fields are booking/source reference, source category, customer type, operating mode, product, Series marker, workflow status, passenger count, date/time, handover fields, Tour Code, boat type, canoe allocation, Excel comparison state, and an audit event.
- No passenger name, email, phone, passport, health information, payment information, or free-text customer notes belong in the pilot ledger.
- The service account has Editor access on the Live Pilot Ledger only. It retains Viewer access on the approved mirror. The Sales and Ops source workbooks are unchanged.
- Only `hos@saigonriverstar.com`, `linh.bui@saigonriverstar.com`, `ops.resav@saigonriverstar.com`, and `sales@saigonriverstar.com` are authorized to create or update live pilot records.
- Keep the portal and its API disabled in Production.

## Team procedure

1. Sales enters a new request with its existing Sales Booking Code. Use `New Request` or `Pending` until Sales confirms it. A request may be SIC, Charter/Private, FAM, or a currently unclassified mode. Do not infer Series from the customer category, group size, or private/charter mode.
2. Sales marks `Series` only when the source has a confirmed Series classification. Sales continues the current Excel update process.
3. When the source workbook is updated, change the portal comparison value to `Đã nhập Excel`. After a second person compares key booking fields, use `Đã đối chiếu khớp` or `Cần xử lý lệch`.
4. Ops records or updates the departure/allocation with the source Tour Code and boat code. A confirmed allocation has a maximum configured capacity of 30 passengers for that canoe.
5. Củ Chi No Lunch may be marked Confirmed only when a confirmed Series Booking Code is recorded and the retail boat is different from the Series boat. Củ Chi With Lunch and No Lunch cannot both be Confirmed for retail on the same date.
6. OTA remains outside this pilot. Do not use the portal as a payment register, public availability screen, or replacement for existing Sales/Ops forms.
7. If a booking is already present, edit its existing portal record. Do not create a second record with the same source system and source booking reference.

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
```

The existing Google OAuth settings must include the four accounts in `OPS_ALLOWED_EMAILS`. The existing Vercel OIDC and Workload Identity Federation configuration must be limited to the Preview deployment. The service-account principal needs `roles/iam.workloadIdentityUser` for that Preview provider and Sheets scope is requested only for short-lived impersonated access.

For this Preview branch, register the exact Google OAuth redirect URI `https://sgrs-booking-git-codex-ops-live-2b48d7-sgrss-projects-d60cb9df.vercel.app/api/ops-auth/callback` and set the same value in `OPS_AUTH_REDIRECT_URI`.

After Preview deploy, verify login and denial for an unlisted account, create and update a non-PII test record, verify the audit row, validate the 30-seat capacity and No Lunch Series checks, and verify no rows changed in the source workbooks, mirror, Airtable, website dates, or payments. Then delete the pilot test rows if the team prefers a clean operational start. Do not enable Production.
