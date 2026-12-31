import { NextRequest, NextResponse } from 'next/server';
import { getOrderFromAirtable } from '@/lib/airtable';
import { buildPaymentUrl, OnePayParams } from '@/lib/onepay';
import { toOnePayTxnReference } from '@/lib/booking-code';

export async function POST(request: NextRequest) {
  try {
    const { orderId } = await request.json();

    if (!orderId) {
      return NextResponse.json({ error: 'Order ID is required' }, { status: 400 });
    }

    // 1. Fetch order from Airtable
    const order = await getOrderFromAirtable(orderId);
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // 2. Check if already paid
    if (order.payment_status === 'paid' || order.PaymentStatus === 'Paid') {
      return NextResponse.json({ error: 'Order already paid' }, { status: 400 });
    }

    // 3. OnePay Config
    const env = process.env || {};
    const merchant = env.ONEPAY_MERCHANT || '';
    const accessCode = env.ONEPAY_ACCESS_CODE || '';
    const secret = env.ONEPAY_HASH_SECRET || '';
    const baseUrl = env.ONEPAY_URL || '';

    if (!merchant || !accessCode || !secret) {
      return NextResponse.json({ error: 'Payment Gateway Configuration Error' }, { status: 500 });
    }

    const amountInCents = (Number(order.Amount) * 100).toString();
    // OnePay limits vpc_OrderInfo to 34 chars, letters/digits/spaces only (same style as the pre-3f41d84 value that worked)
    const orderInfo = `Booking ${order.OrderID.replace(/[^a-zA-Z0-9]+/g, ' ').trim()}`.substring(0, 34);

    const forwardedFor = request.headers.get('x-forwarded-for');
    // OnePay's firewall blocks IPv6 loopback (::1)
    const rawIp = forwardedFor ? forwardedFor.split(',')[0].trim() : '';
    const clientIp = !rawIp || rawIp === '::1' ? '127.0.0.1' : rawIp;

    // No trailing slash: a base URL ending in '/' produced '//api/ipn', which OnePay rejects
    const siteUrl = (process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

    const params: OnePayParams = {
      vpc_AccessCode: accessCode,
      vpc_Amount: amountInCents,
      vpc_Command: 'pay',
      vpc_Currency: 'VND',
      vpc_Locale: 'en',
      vpc_MerchTxnRef: toOnePayTxnReference(order.OrderID), // OnePay reference is alphanumeric; mapped back in onepay-result
      vpc_Merchant: merchant,
      vpc_OrderInfo: orderInfo,
      vpc_ReturnURL: `${siteUrl}/api/ipn`,
      vpc_CallbackURL: siteUrl.startsWith('https') ? `${siteUrl}/api/callback` : '', // OnePay cannot reach localhost
      vpc_Version: '2',
      vpc_TicketNo: clientIp,
      user_Customer_Email: order.Email,
      user_Customer_Phone: order.Phone,
    };

    const paymentUrl = buildPaymentUrl(params, baseUrl, secret);

    return NextResponse.json({ paymentUrl });

  } catch (error) {
    console.error('Repay Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
