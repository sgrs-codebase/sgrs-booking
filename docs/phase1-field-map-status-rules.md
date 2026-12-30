# SGRS Booking Phase 1 — Field Map and Status Rules

Status: Step 1 working specification, based on read-only review on 2026-12-28. No Google Sheet or production data has been changed.

Confirmed by SGRS on 2026-12-28: Overseas Agent maps to B2B, and every passenger including infants counts as one seat toward the 30-guest operational cap.

## Sources reviewed

- `NEW LEAD TRACKING (Request Management)` — `LEAD TRACKING` and `LEAD TRACKING Rules`
- `BOOKING MASTER (PASSENGER LIST)` — `BOOKING MASTER (Passenger List)` and `OPE CONTROL & DEPARTURE CONTROL CONTROL`
- `CODE RULES & INSTRUCTION.docx`
- Local booking application source and current booking flow

The existing `SGRS Ops Portal - Booking & Slot Mirror` was also checked by workbook metadata and header/formula cells only. It has three tabs (`Sales`, `Ops Passenger`, `Ops Departure`) and uses `IMPORTRANGE` to copy the allowlisted fields from the two source workbooks. The formulas currently map the Sales Booking Code, status, category, product, operating type, quantity, date, handover and Booking Segment. The Operations mirror carries the approved passenger-level aggregation columns and departure-control columns. No guest identity values were read from the mirror.

Drive metadata currently reports `shared=false` for the mirror and returns only an owner permission. This is restrictive, which is good for minimizing exposure, but service-account access is not verified. The portal cannot be assumed to read it until the dedicated read-only service account is granted Viewer access and the connection is tested. No sharing permissions were changed.

## Source-of-truth boundaries observed

| Record | Existing primary identifier | Existing purpose | Phase 1 handling |
|---|---|---|---|
| Sales request / booking | Booking Code (sheet header is `BKK CODE`) | Inquiry through confirmation/cancellation and handover | Preserve the existing code and row. Do not regenerate it during sync. |
| Invoice | Invoice ID | Financial cross-reference, created after confirmation according to the Sales rules | Keep separate from booking and departure identifiers. |
| Operations tour | Tour Code | OPE planning and execution. OPE rules state one row per Tour Code/departure. | Keep as the OPE identifier. Confirm its cardinality against Booking Code before automation. |
| Passenger | Booking Code + Tour Code + passenger row | End-user passenger list used by Sales, OPE and Finance | Do not mirror passenger names or ID data into the slot portal. |
| Website order | Current app Order ID | Online order, payment and booking state | Preserve the current Order ID. Add a stable cross-reference to the canonical booking record. |
| Public inventory | TourDate / date record in the booking app | Date, product and available slot data used by the booking calendar | Replace independent manual availability edits with the approved central inventory service after testing. |

## Existing Sales fields and controlled values

The Sales tracker already includes Booking Code, Invoice ID, Inquiry Date, Sales PIC, STATUS, Customer Categories, Agent Name, Product Code, tour type, quantity, departure date, guest name, payment due date, total amount, payment process, OPE handover, handover date, note and Booking Segment.

| Existing field | Current values or meaning | Mapping rule |
|---|---|---|
| `STATUS` | New Request, Confirmed, Pending, Cancelled, Done | Keep the exact labels in the sheet. `New Request` does not reserve slots. `Confirmed` reserves capacity after validated allocation. `Pending` reserves only if an explicit hold is recorded with an expiry. `Cancelled` releases capacity. `Done` is historical completion and must not reopen inventory. |
| `Customer Categories` | TA/DMC, OTA, Corporate, Overseas Agent, Concierge/Affiliates, Khách lẻ | Preserve this commercial category. Normalize TA/DMC, Corporate and Overseas Agent to B2B; Khách lẻ to B2C; OTA and Concierge/Affiliates to B2B2C. Do not replace this field. |
| Tour type | SIC, Charter/Private, FAM, Nội bộ. The cell validation permits multiple selections. | Keep the raw value. Normalize Charter/Private to an exclusive inventory mode, never to SIC. Keep combinations with FAM visible for review. |
| `Booking Segment` | Series, Non-series | Preserve as the B2B booking attribute. Do not reuse it as customer type or as the public departure status. |
| `Product Code` | Product identifier | Validate against the product registry before publishing inventory. |
| `Payment process` | Full amount, Deposit, Credit, No payment yet, N/A | Keep separate from booking status. |
| `OPE Handover` | Pending, Handed Over | Handover is a workflow milestone, not a payment or booking status. |

## Normalized fields for the integration layer

These are logical fields for the central service. This specification does not add them to a live Sheet.

| Canonical field | Purpose | Source or proposed value |
|---|---|---|
| `BookingId` | Immutable internal record key | Generated once by the central service. |
| `BookingCode` | Human-readable cross-channel booking reference | Existing Sales Booking Code for Sales bookings. Website orders receive a WEB-prefixed code. Existing Order IDs remain unchanged and are stored as aliases. |
| `SourceCategory` | Existing commercial category | Copy of the Sales `Customer Categories` value. |
| `CustomerType` | High-level customer model | B2B, B2C or B2B2C, derived from an approved mapping. |
| `SourceChannel` | Marketing or distribution attribution | Website, Google Search, Social, TA/DMC, OTA, affiliate or other approved value. Store UTM values separately. |
| `BookingSegment` | Series status recorded for B2B bookings | Series or Non-series. Website retail orders leave this unset unless Sales/Ops explicitly classifies the booking. |
| `OperatingMode` | How the service is operated | SIC, Private, Charter, FAM or Internal, mapped from the existing tour type. |
| `ProductCode` | Exact sellable product and option | Registry value such as CCHL or CCHO. Do not use an ambiguous code such as CCHD for option-specific inventory. |
| `DepartureId` | Inventory unit for one sellable departure | Generated by central service and linked to product, date/time and allocated boat. |
| `TourCode` | OPE execution reference | Created/maintained by Operations under its current process. |
| `InvoiceId` | Finance reference | Retained as a separate cross-reference. |
| `BookingStatus` | Commercial booking lifecycle | Map from exact Sales values without changing the sheet labels. |
| `PaymentStatus` | Money collection state | Map from the existing payment workflow plus verified payment provider events. |
| `CapacityReserved` | Number of seats held by this booking | Adults + children + infants. Every passenger, including infants, consumes one capacity unit. |

## Product code registry — working values

| Code | Meaning from source material | State |
|---|---|---|
| `CCBD` | Củ Chi Bình Dương | Existing code. |
| `CCHL` | Củ Chi Half Day with lunch | Existing code in the provided Sales instruction. |
| `CCHO` | Củ Chi Half Day without lunch | Existing code in the provided Sales instruction. |
| `VSTA` | Vàm Sát Thạnh An | Existing code. |
| `NTSR` | Proposed code for Night Tour Sai Gon River | Not approved. Keep as draft until product details and code are confirmed. |
| `CCHD` | Used in a Google Ads campaign name | Ambiguous against CCHL/CCHO. Do not use for inventory or reporting until renamed or mapped. |

## Slot and departure rules for Phase 1

1. Capacity is at most 30 guests per allocated canoe. A 36-seat registration capacity does not override the operational cap.
2. A confirmed Series/private allocation and public retail allocation must be represented separately by boat and departure.
3. No Lunch retail can open only when an eligible Series departure exists and Ops allocates a separate canoe for the retail group.
4. A date supports at most one retail meal option. With Lunch may open on its own when Ops allocates a canoe. No Lunch follows the Series rule above.
5. The operational business rule allows departures below 10 guests, including four guests. The system must not impose a 10-person minimum.
6. A booking request does not become a capacity hold unless its state and hold expiry are explicit.
7. Slot writes must be atomic. Booking-site checkout and Sales/Ops updates must not independently decrement separate copies of inventory.

## Decisions to resolve before live sync

1. Confirm whether `Pending` in Sales ever means a capacity hold. If yes, specify the owner and expiry rule. If not, Pending remains non-reserving.
2. Confirm the relationship between Booking Code, Tour Code and a sellable Departure. The Sales rules say Ops creates Tour Code after handover, and OPE rules say one row is one Tour Code/departure. The existing passenger master links a passenger to both codes. The integration should support a separate DepartureId instead of assuming Booking Code and Tour Code are interchangeable.
3. Confirm whether `Series/Non-series` applies only to Sales/TA bookings, while the departure inventory separately carries `HasSeriesAllocation` for the No Lunch retail rule. This is the recommended separation.

## Safety constraints for implementation

- Do not rename or reorder existing Sales or OPE columns.
- Do not put guest names, email, phone, passport or health details in the inventory mirror or portal.
- Keep existing Booking Codes, Tour Codes, Order IDs and Invoice IDs unchanged.
- Make new integration fields additive and versioned. Validate against a copy or test environment before any production sync.
- Do not publish a booking date until the boat allocation and option rule pass validation.
- Keep OnePay credentials and provider secrets server-side. Never store card details in the SGRS app.

## Integration code review notes

- The current local `/api/ops/sources` endpoint returns connection-health diagnostics and row counts. It does not yet reconcile the three source projections into a live departure inventory table.
- The Sheets service account reader uses the Sheets read-only scope and the current approved ranges match the three mirror tab names. Keep the allowlist centralized and reject caller-supplied ranges that are not in that list.
- The local reader now checks each request against the exact approved range and the configured Sales/Operations mirror workbook ID. Local tests cover allowed ranges, wrong workbook IDs, broad passenger ranges and unapproved tabs.
- The local booking, availability and Ops projections now count Adults + Children + Infants and cap public 36S capacity at 30. The existing 35-slot fallback was removed from the local code path. These changes are not deployed.
- Website orders and Sales/Operations records still have separate availability paths. A read-only portal cannot prevent double-sells. Do not use it to open public dates until the shared atomic reservation path is implemented and tested.
- Sales and Ops source workbook time zones are reported as `Asia/Bangkok` and `Asia/Saigon`, while the mirror is `Etc/GMT`. All date-only values should be normalized as date-only strings and all departure timestamps should use one documented business time zone, proposed as `Asia/Ho_Chi_Minh`.
- Existing local inventory code now maps the Sales value `Charter/Private` to an exclusive inventory mode. It preserves the source label and will not pool that booking with SIC. The existing multi-select also permits `SIC, FAM`, and its pax quantity must include guests who occupy seats.
