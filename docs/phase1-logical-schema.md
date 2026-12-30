# SGRS Booking Phase 1 — Logical Data Schema

Status: local design artifact. A managed PostgreSQL provider connected through Vercel Marketplace is recommended for the shared ledger. No database or connected workbook has been changed. Migration draft is in `db/migrations/0001_phase1_inventory_ledger.sql`.

## Design goals

- One authoritative inventory ledger for website and Ops slot decisions.
- Preserve the current Sales and Operations workbook structures.
- Keep Booking Code, Tour Code, Invoice ID and website Order ID as separate identifiers.
- Prevent capacity oversell through one atomic reservation transaction.
- Keep passenger personal data outside the booking/slot mirror and the general Ops portal.
- Keep raw source labels alongside normalized values so the source workbooks remain traceable.

## Core records

### Product

One row per sellable product or option.

| Field | Type | Notes |
|---|---|---|
| `product_code` | text, primary key | Existing approved code, for example `CCHL`, `CCHO`, `CCBD`, `VSTA`. |
| `display_name` | text | Public/internal label, versioned separately from the code. |
| `meal_option` | enum, nullable | `WITH_LUNCH`, `NO_LUNCH`, or null for products without this choice. |
| `active_state` | enum | Draft, active, paused, retired. Night Tour remains draft until the product is defined. |
| `operational_max` | integer | Default 30 for a 36S canoe. A lower product-specific cap may apply. |

### Departure

One row per sellable service on a date, time and allocated boat. A departure is the slot unit used by the website.

| Field | Type | Notes |
|---|---|---|
| `departure_id` | UUID, primary key | Internal stable key. |
| `product_code` | foreign key | Determines lunch option and customer-facing product. |
| `service_date` | date | Stored as a date, without timezone conversion. |
| `departure_time` | local time | SGRS business timezone, proposed as `Asia/Ho_Chi_Minh`. |
| `boat_id` | text, nullable | Assigned by Ops. The public date cannot open without a valid assignment. |
| `capacity` | integer | `min(boat operational limit, product cap)`. Never above 30 for a 36S boat. |
| `has_confirmed_series` | boolean | Derived from an eligible, confirmed Series allocation for the matching date and route. Never inferred from agent, group size or booking notes. |
| `retail_option_for_date` | enum, nullable | One of With Lunch or No Lunch. Allows only one retail meal option per date. |
| `public_state` | enum | Draft, closed, open, sold out, blocked for reconciliation, completed. |
| `version` | integer | Incremented during every inventory change for conflict-safe writes. |

### Booking

One row per independently managed booking from Sales, the website or a future OTA adapter.

| Field | Type | Notes |
|---|---|---|
| `booking_id` | UUID, primary key | Immutable internal record key. |
| `source_system` | enum | Sales, Website, OTA or another approved connector. |
| `source_booking_ref` | text | Existing Booking Code or Order ID, retained exactly. Unique with `source_system`. |
| `customer_category_raw` | text | Exact current Customer Categories label where available. |
| `customer_type` | enum, nullable | TA/DMC, Corporate and Overseas Agent → B2B; Khách lẻ → B2C; OTA and Concierge/Affiliates → B2B2C. Keep null for an unrecognized category. |
| `source_channel` | text, nullable | Google Search, Website direct, Social, TA/DMC, OTA, affiliate, etc. Marketing source is separate from customer type. |
| `product_code` | foreign key | Exact product option. |
| `operating_mode_raw` | text | Source value such as SIC, Charter/Private, FAM or Internal. |
| `operating_mode` | enum | SIC, PRIVATE_OR_CHARTER, FAM, INTERNAL or UNCLASSIFIED until the source meaning is resolved. Unknown labels fail closed. |
| `booking_segment` | enum, nullable | Series or Non-series from Sales. Not a synonym for customer type. |
| `sales_status_raw` | text, nullable | Exact source status. |
| `booking_status` | enum | New Request, Pending, Confirmed, Cancelled, Done. |
| `payment_status` | text, nullable | Kept separate from booking status and updated from verified payment events. |
| `adults`, `children`, `infants` | integer | Counts copied from source. All travellers, including infants, count as one capacity unit each. |
| `hold_expires_at` | timestamp, nullable | Only explicit, unexpired holds occupy inventory. |
| `web_order_id`, `sales_booking_code`, `tour_code`, `invoice_id` | text, nullable | Cross-references only. Do not merge these identifiers. |
| `updated_at`, `source_updated_at` | timestamp | Reconciliation and audit support. |

### BookingDepartureAllocation

Joins booking records to inventory departures. This avoids assuming that Booking Code and Tour Code are interchangeable or that a booking always maps to exactly one operating departure.

| Field | Type | Notes |
|---|---|---|
| `allocation_id` | UUID, primary key | Internal stable allocation key. |
| `booking_id` | foreign key | Booking being allocated. |
| `departure_id` | foreign key | Departure consuming capacity. |
| `tour_code` | text, nullable | OPE reference for the operating departure. |
| `allocated_capacity_units` | integer | Count applied to the departure after the infant policy is confirmed. |
| `allocation_state` | enum | Proposed, held, confirmed, released, reconciliation_required. |

### InventoryEvent

Append-only audit trail for booking and slot changes.

| Field | Type | Notes |
|---|---|---|
| `event_id` | UUID, primary key | Stable event key. |
| `booking_id`, `departure_id` | foreign keys, nullable | Relevant booking and/or departure. |
| `event_type` | enum | Request received, hold created, booking confirmed, cancelled, allocation changed, date opened/closed, reconciliation blocked/unblocked. |
| `source_system` | text | Originating source or user action. |
| `occurred_at` | timestamp | UTC event timestamp. |
| `actor_id` | text, nullable | Service or authorized staff identity. |
| `details` | JSON, minimized | No guest personal data. |

## Source-of-truth and handover behavior

1. Sales remains the source for B2B request, Booking Code, customer category, product, quantity, departure date, Booking Segment and confirmation/cancellation status before handover.
2. Operations remains the source for boat assignment, Tour Code, final departure allocation and post-handover pax reconciliation.
3. Website checkout creates a booking and a capacity hold through the inventory API. The existing Airtable order record may remain as a downstream operational mirror during migration.
4. A confirmed Sales reservation remains counted until an Operations record with the same Booking Code is found and reconciled. The Sales count must not be released before the Ops count is accepted.
5. After reconciliation, use the Operations allocation as the count authority while keeping one canonical booking record. Do not count the same Booking Code once from Sales and again from Operations.
6. A missing or contradictory Operations record after handover creates a reconciliation alert and blocks public sale of affected capacity.
7. Passenger details remain in the permissioned booking/operations system. The slot portal receives aggregate counts and identifiers only.

## Atomic reservation transaction

For a public booking, the API should validate product state, departure open state, selected meal option, boat allocation, confirmed Series condition where required and remaining capacity in one transaction. It then locks or compare-and-swaps the departure version, creates the booking and allocation, and records an inventory event. Any failed write rolls back the hold and does not proceed to a payment redirect.

For Sales/Ops imports, ingestion should be idempotent on `(source_system, source_booking_ref)`. A rerun updates the same source record instead of adding duplicate seat counts. Conflicting product, date, mode, Booking Code or Tour Code mappings block the affected departure pending reconciliation.

## Deferred choices

- Whether `Pending` can represent a hold and where the expiry is stored. The current Sales workbook has no explicit hold-expiry field, so Pending is non-reserving until one is approved.
- Exact cardinality between Booking Code, Tour Code and Departure. The schema supports one-to-many allocation without assuming current practice.
- Provider provisioning and migration execution. Neon through the Vercel Marketplace is the current recommendation for evaluation. No provider has been provisioned and no migration has been run. Confirm the provider plan and configure a Preview database before applying the draft schema there.
