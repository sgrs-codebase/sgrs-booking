# SGRS booking and slot flow

## Document status

This document describes the verified source and the current local Preview-branch work as of 28 December 2026. The read-only CCHL mirror connection was verified on a protected Vercel Preview deployment. The new menu/meal-option code in this working copy has not yet been deployed. Production remains unchanged.

Earlier versions of this document described a 35-slot default and an automatic first-booking/minimum-six payment rule. Those details do not match the current local checkout logic or the approved 30-guest operating cap, so they are removed here.

## Current local booking architecture

The website booking application uses Airtable tables `Tours`, `TourDates` and `Orders`. A public date must have a pre-existing `TourDates` record. Checkout does not create a missing date automatically.

The booking form sends adult, child and infant counts. All passengers count as one capacity unit each. The local source now caps a configured public date at 30 guests per 36S canoe. A lower configured cap remains effective. Missing capacity defaults to 30. Invalid or negative capacity fails closed.

## Availability behavior

1. The selected product, date and time must match a `TourDates` record.
2. Public capacity is the lower of the configured slot count and 30.
3. Paid Orders occupy their passenger count.
4. Pending card Orders occupy their passenger count for the configured card hold window, defaulting to 30 minutes.
5. Pending QR Orders occupy their passenger count for the configured QR hold window, defaulting to 72 hours.
6. Failed and cancelled Orders do not occupy capacity.
7. Availability subtracts adults, children and infants.

The availability check and the later Airtable Order write remain separate operations. This does not provide an atomic reservation under simultaneous checkout requests and Sales/Ops updates. A transaction-capable shared inventory service is still required before the website and B2B sources can safely sell the same last seats.

## Checkout behavior in local source

Checkout requires a valid tour, date, customer email and phone, a preconfigured TourDate, and non-negative integer guest counts. At least one guest is required. The requested slot count includes infants.

The payment method selects OnePay or QR bank transfer. The prior automatic split based on date type, first booking or a six-adult threshold is not active in the local checkout code.

The order is written to Airtable before the payment or QR confirmation flow continues. If the Airtable write fails, checkout returns an error and does not start payment. OnePay callbacks remain responsible for payment verification and updating the booking/payment states.

## B2B and Operations sources

The Sales tracker controls inquiry and booking status through confirmation or cancellation and handover. Its relevant fields include Booking Code, STATUS, Customer Categories, Product Code, Tour Information Type, quantity, departure date, OPE Handover, Handover Date and Booking Segment.

The Operations workbook contains a passenger-level booking master and a departure-control sheet. Passenger names and identification fields are not required in the slot mirror. A confirmed Sales Booking Code must be reconciled with Operations after handover. Mismatched or missing Ops data must block automatic public capacity release until reviewed.

The private mirror contains three allowlisted tabs. Its current read-only projection covers ten Sales fields, nine Ops passenger/booking fields and six Ops departure-control fields. Exact source ranges are enforced in the reader. The dedicated service account successfully read the mirror from protected Preview using short-lived Vercel OIDC credentials and read-only Google Sheets scope. No service-account key is stored in the project.

The local `/api/ops/sources` endpoint only reports connection health and row counts. The `/cchd-preview` page shows aggregate status and the Series gate. It does not publish a reconciled departure calendar and does not write to Sales, Operations, Airtable or the website.

## Product and boat rules

- CCHL and CCHO are separate sellable products.
- One retail boat can offer only one meal option per date.
- CCHO can open only on a confirmed, active Series date and needs a separate boat from the Series/private service.
- The current code requires an explicit future Series row with `Sales Status=Confirmed`, a Củ Chi Product Code, `Booking Segment=Series` and a valid pax value that fits within 30 guests on one boat. Dates are compared using the Vietnam calendar day. After OPE handover, it also requires an Ops departure matching the same Booking Code and date.
- CCHL and CCHO date sets are checked for same-day overlap. If both meal options are configured for the same retail date, both are hidden until the conflict is resolved.
- The gate is active only in the protected Preview environment. The checkout API rejects every Preview submission before writing an order or calling a payment provider.
- A Series booking is identified only by the explicit Sales Booking Segment value. Agent category, mode, pax count or free-text notes cannot infer Series.
- No software minimum pax is applied. SGRS may operate with four guests.
- A booking marked Charter/Private uses a dedicated exclusive inventory mode. It must not be pooled with SIC, while the original Sales value remains available for OPE review.

## Next implementation requirements

1. Populate the existing Sales Booking Segment field on confirmed Series rows without changing the Sales or Ops form layouts. The current mirror has the header but no Series values, so the gate currently has zero eligible dates.
2. Add the CCHO row to Airtable Tours with public adult price 4,050,000 VND, a confirmed child-price rule, product details and the correct CCHO code. No CCHO product record is currently returned by the public Tours API.
3. Add CCHO TourDates only after Ops confirms the separate retail boat. Keep the date mutually exclusive with CCHL on the retail boat.
4. Confirm a transaction-capable database provider and configure credentials outside source control.
5. Add a single atomic inventory API for Sales/Ops allocations and website holds, with source-prefixed cross-reference keys.
6. Test duplicate imports, status transitions, Series gating, the 30-seat cap, infant counts, cancellations and two simultaneous attempts for the final seat.
7. Deploy the changes to protected Preview, review the customer flow, then request separate approval before any Production rollout.

See [`docs/SGRS_PLATFORM_FLOW_MAP.md`](docs/SGRS_PLATFORM_FLOW_MAP.md) for the field-by-field source map, one-funnel identity model and release checklist.
