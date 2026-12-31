import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { 
  getToursFromAirtable, 
  saveOrderToAirtable, 
  getOrdersByEmailAndDate, 
  getTourDate, 
  calculateAvailableSlots
} from '@/lib/airtable';
import { buildPaymentUrl, OnePayParams } from '@/lib/onepay';
import { countPassengerSeats, hasValidPassengerCounts } from '@/lib/ops-inventory';
import { CCHO_TOUR_ID, CCHL_TOUR_ID } from '@/lib/cchd-no-lunch-gate';
import { isCchdOptionDateOpen } from '@/lib/cchd-date-release';
import { allocateWebsiteBookingCode } from '@/lib/ops-live-pilot-store';
import { toOnePayTxnReference } from '@/lib/booking-code';

export async function POST(request: NextRequest) {
  try {
    // This deployment is authorized for read-only Preview review. Block every
    // booking before validation, Airtable writes, or payment-provider calls.
    if (process.env.VERCEL_ENV === 'preview') {
      return NextResponse.json({
        error: 'Preview is read-only. Booking and payment are not enabled.',
      }, { status: 403, headers: { 'Cache-Control': 'private, no-store' } });
    }

    const body = await request.json();
    const { tourId, adults: adultsRaw, children: childrenRaw, infants: infantsRaw, customerInfo, date, returnDate, time, guests, hotelPickup, paymentMethod } = body;

    const adults = Number(adultsRaw || 0);
    const children = Number(childrenRaw || 0);
    const infants = Number(infantsRaw || 0);

    console.log(`[Checkout] Processing order for ${tourId} on ${date}. Adults: ${adults}, Children: ${children}`);

    // 0. Server-side validation
    if (!tourId || !date || !customerInfo?.email || !customerInfo?.phone) {
      console.error('[Checkout] Missing required fields');
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    if (!hasValidPassengerCounts(adults, children, infants)) {
      console.error(`[Checkout] Invalid guest counts: ${adults}, ${children}, ${infants}`);
      return NextResponse.json({ error: 'Invalid guest counts' }, { status: 400 });
    }
    if (countPassengerSeats(adults, children, infants) < 1) {
      return NextResponse.json({ error: 'At least one guest is required' }, { status: 400 });
    }

    const travelDate = new Date(date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (travelDate < today) {
      console.error(`[Checkout] Travel date in the past: ${date}`);
      return NextResponse.json({ error: 'Travel date cannot be in the past' }, { status: 400 });
    }

    if (tourId === CCHO_TOUR_ID || tourId === CCHL_TOUR_ID) {
      if (!await isCchdOptionDateOpen(tourId, date)) {
        return NextResponse.json({
          error: tourId === CCHO_TOUR_ID
            ? 'This No Lunch departure is not available. It can only be opened on an eligible confirmed Series date.'
            : 'This With Lunch departure is not released for the selected date.',
        }, { status: 409, headers: { 'Cache-Control': 'private, no-store' } });
      }
    }

    // 1. Validate Tour (Fetch from Airtable)
    const tours = await getToursFromAirtable();
    const tour = tours.find(t => t.id === tourId);

    if (!tour) {
      console.error(`[Checkout] Tour not found: ${tourId}`);
      return NextResponse.json({ error: 'Invalid Tour ID' }, { status: 400 });
    }

    // 2. Check for Duplicate Booking (same email and date within 30 mins) - NO CACHE
    const duplicateOrders = await getOrdersByEmailAndDate(customerInfo.email, date, false);

    if (duplicateOrders.length > 0) {
      console.warn(`[Checkout] Duplicate booking detected for selected date ${date}`);
      return NextResponse.json({ 
        error: 'You already have a booking being processed or confirmed for this date. Please check your email, or contact our Sales team if you need to change it.'
      }, { status: 400 });
    }

    // 3. Get TourDate record and Check Availability - NO CACHE
    // We no longer automatically create TourDate records. They must be pre-set in Airtable.
    const tourDate = await getTourDate(tourId, date, time || undefined, false);
    
    if (!tourDate) {
      console.warn(`[Checkout] Date ${date} is not open for tour ${tourId}`);
      return NextResponse.json({ 
        error: 'Sorry, this tour is not available on the selected date.' 
      }, { status: 400 });
    }

    const { available: availableSlots, exists } = await calculateAvailableSlots(tourId, date, time || undefined, false);
    const requestedSlots = countPassengerSeats(adults, children, infants);
    
    console.log(`[Checkout] Availability check: Requested ${requestedSlots}, Available ${availableSlots}, Exists ${exists}`);

    if (!exists) {
      // This should ideally not happen if getTourDate passed, but for safety:
      return NextResponse.json({ 
        error: 'Sorry, this tour is not available on the selected date.' 
      }, { status: 400 });
    }


    if (availableSlots < requestedSlots) {
      console.warn(`[Checkout] Not enough slots: Requested ${requestedSlots}, Available ${availableSlots}`);
      return NextResponse.json({ 
        error: `Sorry, only ${availableSlots} slots available for this date.` 
      }, { status: 400 });
    }

    // 4. Calculate Price (Server-side validation)
    const amount = (adults * tour.adultPrice) + (children * tour.childPrice) + (infants * tour.infantPrice);

    if (amount === 0) {
      console.error('[Checkout] Calculated amount is 0');
      return NextResponse.json({ error: 'Invalid Amount' }, { status: 400 });
    }

    // 5. Flow Decision Logic
    // Once the user reaches Step 4, the selected payment method should
    // determine the next step directly. Do not auto-fallback to awaiting confirmation.
    const flow: 'payment' | 'qr_bank' = paymentMethod === 'qr_bank' ? 'qr_bank' : 'payment';

    console.log(`[Checkout] Final Flow: ${flow.toUpperCase()}`);

    // 6. Allocate the website booking code from the shared SGRS registry.
    // The registry stores source, product, date and code metadata only.
    let orderId: string;
    try {
      orderId = await allocateWebsiteBookingCode({ departureDate: date, requestId: randomUUID(), productCode: tour.codeName || tourId.slice(0, 4).toUpperCase() });
    } catch (codeError) {
      const errorName = codeError instanceof Error ? codeError.name : 'UnknownError';
      console.error(`[Checkout] Booking code allocation failed (${errorName})`);
      return NextResponse.json({
        error: 'We could not complete checkout right now. Please try again shortly.',
      }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
    }


    const customerEmail = String(customerInfo.email).trim();
    const customerPhone = String(customerInfo.phone).replace(/\D/g, '');

    // 8. Create Order in Airtable
    const orderSaved = await saveOrderToAirtable({
      OrderID: orderId,
      Timestamp: new Date().toISOString(),
      CustomerName: `${customerInfo.firstName} ${customerInfo.lastName}`,
      Email: customerEmail,
      Phone: customerPhone,
      TourID: tourId,
      Guests: `${adults} Adults, ${children} Children, ${infants} Infants`,
      Adults: adults,
      Children: children,
      Infants: infants,
      Amount: amount.toString(),
      PaymentStatus: flow === 'payment' ? 'Pending' : 'QR Pending',
      booking_status: 'awaiting_confirmation', // Always starts here
      payment_status: 'pending',
      OnePayRef: '',

      FullGuestDetails: JSON.stringify(guests || []),
      // Empty pick-up address means the guest arrives on their own
      HotelPickup: typeof hotelPickup === 'string' && hotelPickup.trim()
        ? hotelPickup.trim()
        : 'NO TRANSFER SERVICE',
      TravelDate: date,
      ReturnDate: returnDate,
      DepartureTime: time
    });

    if (!orderSaved) {
      return NextResponse.json({
        error: 'We could not register this booking. No payment was started. Please try again shortly.',
      }, { status: 503 });
    }

    if (flow === 'qr_bank') {
      // The transfer is verified by hand, so tell the guest we received the request.
      // A failed email must not fail the booking that was already saved.
      try {
        const { sendBookingReceivedEmail } = await import('@/lib/email');
        await sendBookingReceivedEmail(orderId);
      } catch (emailError) {
        const errorName = emailError instanceof Error ? emailError.name : 'UnknownError';
        console.error(`[Checkout] Booking Received email failed (${errorName})`);
      }

      return NextResponse.json({ qrPayment: true, orderId });
    }

    // 9. Payment Flow - OnePay
    const env = process.env || {};
    const merchant = env.ONEPAY_MERCHANT || '';
    const accessCode = env.ONEPAY_ACCESS_CODE || '';
    const secret = env.ONEPAY_HASH_SECRET || '';
    const baseUrl = env.ONEPAY_URL || '';

    if (!merchant || !accessCode || !secret) {
      return NextResponse.json({ error: 'Payment Gateway Configuration Error' }, { status: 500 });
    }

    const amountInCents = (amount * 100).toString();
    const forwardedFor = request.headers.get('x-forwarded-for');
    // OnePay's firewall blocks IPv6 loopback (::1)
    const rawIp = forwardedFor ? forwardedFor.split(',')[0].trim() : '';
    const clientIp = !rawIp || rawIp === '::1' ? '127.0.0.1' : rawIp;

    // OnePay limits vpc_OrderInfo to 34 chars, letters/digits/spaces only (same style as the pre-3f41d84 value that worked)
    const orderInfo = `Booking ${orderId.replace(/[^a-zA-Z0-9]+/g, ' ').trim()}`.substring(0, 34);

    // No trailing slash: a base URL ending in '/' produced '//api/ipn', which OnePay rejects
    const siteUrl = (process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

    const params: OnePayParams = {
      vpc_AccessCode: accessCode,
      vpc_Amount: amountInCents,
      vpc_Command: 'pay',
      vpc_Currency: 'VND',
      vpc_Locale: 'en',
      vpc_MerchTxnRef: toOnePayTxnReference(orderId), // OnePay reference is alphanumeric; mapped back in onepay-result
      vpc_Merchant: merchant,
      vpc_OrderInfo: orderInfo,
      vpc_ReturnURL: `${siteUrl}/api/ipn`,
      vpc_CallbackURL: siteUrl.startsWith('https') ? `${siteUrl}/api/callback` : '', // OnePay cannot reach localhost
      vpc_Version: '2',
      vpc_TicketNo: clientIp,
      user_Customer_Email: customerEmail,
      user_Customer_Phone: customerPhone,
    };

    let paymentUrl;
    try {
      paymentUrl = buildPaymentUrl(params, baseUrl, secret);
    } catch (signError) {
      console.error('Signing/BuildURL Error:', signError);
      throw new Error(`Signing failed: ${signError instanceof Error ? signError.message : String(signError)}`);
    }

    return NextResponse.json({ paymentUrl });
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    console.error(`[Checkout] Critical error (${errorName})`);
    return NextResponse.json({ error: 'We could not complete checkout. Please try again shortly.' }, { status: 500 });
  }
}
