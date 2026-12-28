# SGRS platform flow and field map

**Snapshot date:** 28 December 2026
**Implementation scope:** protected Vercel Preview only. This work does not publish Webflow or change the Production booking/payment flow.

## 1. Platform map

```text
Google Search / Social / OTA (OTA standby in Phase 1)
                   |
                   v
Webflow marketing site (www.saigonriverstar.com)
  Tour CMS, product story, navigation and Book Now CTA
  CTA passes a stable tourId, for example CCHL
                   |
                   v
Vercel booking app (reservation.saigonriverstar.com)
  Tour details and prices <- Airtable Tours
  Public dates and boat capacity <- Airtable TourDates
  Website inquiries/orders -> Airtable Orders
  Checkout -> payment provider only after server validation
                   |
          +--------+---------+
          |                  |
          v                  v
Sales tracker             Operations booking master
  request/confirm,          passenger list and departure control,
  product, mode,             vessel/route and OPE handover
  Series marker
          \                  /
           \                /
            v              v
       Private read-only mirror
       approved booking/slot fields only
       Vercel Preview reads through OIDC
       no writes to Sales, Ops or Airtable
```

The mirror is a diagnostic bridge. It is not the inventory database and does not make the current website, Sales tracker and Ops master atomic. A future single booking funnel requires one transaction-capable inventory service that owns the slot decision and stores source identifiers.

## 2. System responsibility and authority

| System | Owns | Does not own |
| --- | --- | --- |
| Webflow | Public tour story, menu order, CTA destination and campaign landing content | Inventory, confirmed bookings or payment status |
| Sales tracker | Inquiry status, customer category, product, booking mode, passenger estimate, departure date, Booking Segment and OPE handover state | Website payment/hold state or final vessel allocation after OPE handover |
| Operations master | Operational departure and vessel/route details, passenger-level working records | Marketing copy or website payment state |
| Airtable `Tours` | Booking product IDs, product copy and configured prices | The cross-channel source of truth for bookings unless the missing integration is built |
| Airtable `TourDates` | Explicitly released public dates, time and configured slots | Series detection by itself |
| Airtable `Orders` | Website order and payment lifecycle | TA/DMC source booking identity unless a cross-reference field is added |
| Read-only mirror | Narrow allowlisted projection for Preview checks | Editing, public sale opening or booking creation |

### Authority transition

1. A `New Request` is an inquiry. It never opens or consumes public inventory.
2. A `Confirmed` Sales row with OPE handover pending is the current confirmed Sales allocation.
3. After OPE handover, Ops becomes the departure authority. Reconcile by exact Booking Code and departure date before using the Ops record.
4. `Cancelled` and `Done` are not active inventory.
5. A private/charter booking remains exclusive. It must not be pooled into SIC guest capacity.
6. Each passenger, including an infant, consumes one seat. One 36S departure is capped at 30 operational guests.

## 3. Source fields and destination mapping

### Sales tracker mirror

Current approved range is `Sales!A1:J992`.

| Source column | Current header | Canonical field | Use and rule |
| --- | --- | --- | --- |
| A | Booking Code | `source_booking_code` | Stable source identity. Preserve exactly. Use with `source_system=SALES` for de-duplication. |
| B | Sales Status | `booking_status` | Normalize known values only. New Request is inquiry, Confirmed is active, Cancelled and Done are released. Unknown values are held for review. |
| C | Customer Category | `customer_type` | TA/DMC, Corporate and Overseas Agent map to B2B. Khách lẻ maps to B2C. OTA and Concierge/Affiliates map to B2B2C. Preserve original label too. |
| D | Product Code | `product_code` | Product identity. Known Củ Chi values include CCBD, CCHL and CCHO. Do not infer product from tour text. |
| E | Booking Mode | `booking_mode` | SIC can be pooled only with compatible SIC inventory. Charter/Private remains exclusive. Ambiguous values fail closed. |
| F | Pax | `seat_count` | Count every passenger for capacity. A range is acceptable only for Series existence checks, not slot arithmetic. |
| G | Departure Date | `departure_date` | Normalize only a valid date. Invalid dates cannot release public dates. |
| H | OPE Handover | `handover_state` | Pending means Sales authority. Handed Over means Ops must reconcile by code/date. Unknown values fail closed. |
| I | Handover Date | `handover_date` | Audit/support field. It does not replace matching the Ops Booking Code and date. |
| J | Booking Segment | `booking_segment` | Explicit Series/Non-series marker. Never infer Series from category, mode, pax or free text. |

The mirror currently has the `Booking Segment` header, but no rows marked `Series`. Until Sales records an explicit Series value, the No Lunch gate returns no eligible dates.

### Operations mirror

Approved ranges are `Ops Passenger!A1:I992` and `Ops Departure!A1:F997`. They omit passenger names, email, phone, passport and other direct identifiers.

| Source tab and fields | Canonical mapping | Use |
| --- | --- | --- |
| Ops Passenger: Booking Code | `source_booking_code` | Join to Sales after handover. |
| Pax Type, Customer Category, Platform | `pax_type`, `customer_type`, `channel` | Operational breakdown and channel reporting. Do not use these to infer Series. |
| Route, Departure Date, Tour Code, Boat Type, Operation Status | `route`, `departure_date`, `tour_code`, `boat_type`, `operation_status` | Validate operational handover and actual departure plan. |
| Ops Departure: Tour Code, Booking Code, Departure Date, Route, Total Pax, Boat Type | `tour_code`, `source_booking_code`, `departure_date`, `route`, `seat_count`, `boat_type` | Departure-level reconciliation. A handed-over Series row must match the same Booking Code and date. |

The source mirror is read-only. The current No Lunch gate checks the confirmed Sales Series marker and, when OPE has taken handover, requires an Ops departure row with the same Booking Code and date.

### Website booking app and Airtable

| Current source | Canonical mapping | Notes |
| --- | --- | --- |
| Webflow `tourId` URL parameter | `product_id` | Server looks up the product in Airtable. Never accept price from the URL. |
| Tours `id`, `codeName`, `name`, prices, includes, notes | `product_id`, `product_code`, content and rate | Existing CCHL ID is `cu-chi-binh-duong-half-wl`. The proposed CCHO ID is `cu-chi-binh-duong-half-nl`. |
| TourDates `tourId`, `date`, `departure_time`, `total_slots` | `product_id`, `departure_date`, `departure_time`, `configured_capacity` | A date must be explicitly present. Public capacity is capped at 30. |
| Orders `OrderID`, `TourID`, `TravelDate`, `DepartureTime`, passenger counts, booking/payment status | `website_order_id`, product/date/time, seat counts and lifecycle | Current website ID pattern is `WEB.<tourCode>.<YYMMDD>.<sequence>`. This is different from Sales Booking Code, so a cross-reference is required for the single funnel. |
| Payment callbacks | `payment_status` | Payment confirmation remains separate from Sales confirmation. Do not merge the meanings. |

Current public `/api/tours` data contains CCHL but no CCHO record. No Lunch also needs a separate `Tours` record and date records before a booking form can safely quote and sell it. The adult public rate provided for No Lunch is 4,050,000 VND. A child rate was not supplied as a separate value, so do not invent one.

## 4. Củ Chi Half Day option rules

| Option | Product | Release rule | Boat rule |
| --- | --- | --- | --- |
| With Lunch | CCHL | Public date is explicitly opened for CCHL. | One retail boat/date uses this retail option. Meal venue may be Kawazo or Ben Dinh based on schedule and traffic. |
| Without Lunch | CCHO | Public date is opened only when an active, confirmed Củ Chi Series row exists for that date and has explicit `Booking Segment=Series`. If already handed to OPE, it also needs an exact Ops departure match. | Series/private boat and retail No Lunch boat are separate. The retail boat cannot simultaneously sell With Lunch. Each boat is capped at 30 guests. |

In every entry point, No Lunch must fail closed if the mirror is unavailable, headers change, the segment is blank, status is not Confirmed, the Series pax value is invalid or exceeds 30, the date is invalid/past in Vietnam time, handover cannot be reconciled, or there is no matching public CCHO TourDate. `New Request` never opens the date. Ranges such as `8-24` are accepted only when the full range is within one boat's 30-guest operating limit.

The current Preview code applies the gate to the open-date API, availability API and checkout API. Preview checkout remains blocked even when a Series date qualifies. Production remains closed until separately configured and reviewed.

## 5. One-funnel identity design

Use a composite source identity, never a single ID that can collide:

| Field | Example | Purpose |
| --- | --- | --- |
| `canonical_booking_key` | `SALES:SGRS-123` or `WEB:WEB.CCHL.270228.001` | Unique internal record key with source prefix. |
| `source_system` | `SALES`, `OPS`, `WEB`, `OTA` | Identifies the originating platform. |
| `source_booking_code` | Sales/Ops Booking Code | Cross-system link for B2B and operational handover. |
| `website_order_id` | `WEB.CCHL.270228.001` | Website payment/order reference. |
| `external_reference` | OTA confirmation code | Reserved for OTA phase. |
| `related_booking_key` | Sales booking key attached to a WEB retail order if linked | Prevents separate channels from being double counted. |
| `product_code`, `booking_mode`, `booking_segment`, `customer_type` | CCHO, SIC/private, Series/non-series, B2B/B2C/B2B2C | Normalized search/reporting fields, with raw source values retained. |
| `departure_date`, `departure_time`, `boat_id`, `seat_count` | Date/time/vessel/guest count | Inventory tuple. The seat count includes adults, children and infants. |
| `booking_status`, `payment_status`, `handover_state` | Separate lifecycle values | Preserve workflow semantics and history. |

This mapping is a target model. Current Airtable Orders do not yet contain the full source cross-reference, boat ID or Sales/OTA identifiers. The new shared inventory service should own imports/holds and write an audit event for each change.

## 6. Phase 1 flow and later automation

### Current Preview

- Vercel Preview uses OIDC for a short-lived Google token and reads the private mirror with read-only scope.
- Only the approved booking/slot ranges are fetched. Raw rows and customer-identifying fields are not returned to the browser or logged.
- CCHL status is shown as aggregates. CCHO dates are filtered by explicit confirmed Series rows.
- No writes to Sales, Ops, Airtable, payment providers or Webflow occur from the CCHD Preview page.

### Before opening live public dates

1. Fill the existing Sales `Booking Segment` field for confirmed Củ Chi Series rows. Do not change Sales or Ops form layouts.
2. Create the separate CCHO Airtable Tours record with the confirmed child-pricing rule, inclusions and notes.
3. Create explicit CCHO TourDates only after vessel allocation is verified. Do not open both meal options on the same retail boat/date.
4. Add durable cross-reference fields and idempotent sync logic. Keep OTA out of the write path for Phase 1.
5. Move capacity decisions to one transaction-capable inventory service. Google Sheets mirror and Airtable reads alone cannot prevent two simultaneous buyers or sales staff from taking the last seat.
6. Test New Request, Confirmed, cancellation, handover, Series/no-Series, exclusive/private, duplicate import, 30-seat cap, infants and simultaneous final-seat attempts.
7. Approve and deploy the Production service identity separately from Preview. Production credentials and public release are not part of this implementation.
