import { customerCodeDirectory } from './customer-code-directory.ts';

export type BookingCodeMode = 'SIC' | 'PRI' | 'CHA';
export type BookingServiceTier = '' | 'EXE' | 'LUX';
export type BookingSourceChannel = 'SALES' | 'WEB' | 'QR' | 'OTA' | 'CONCIERGE' | 'OTHER';
export type TourCodeMode = 'SIC' | 'PRI' | 'CHA';

export interface BookingCodeParts {
  mode: BookingCodeMode;
  serviceTier: BookingServiceTier;
  customerCode: string;
  departureDate: string;
  sequence: number;
}

function compactDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    throw new Error('Booking Code cần ngày khởi hành hợp lệ.');
  }
  const [year, month, day] = isoDate.split('-');
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate) {
    throw new Error('Booking Code cần ngày khởi hành hợp lệ.');
  }
  return `${year.slice(-2)}${month}${day}`;
}

export function formatBookingCode(parts: BookingCodeParts): string {
  const customerCode = parts.customerCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{3}$/.test(customerCode)) {
    throw new Error('Mã khách hàng phải là mã 3 ký tự trong danh mục SGRS.');
  }
  if (!Number.isSafeInteger(parts.sequence) || parts.sequence < 1 || parts.sequence > 99_999) {
    throw new Error('Số thứ tự Booking Code phải nằm trong khoảng 00001–99999.');
  }
  // SGRS convention leaves the standard SIC code unprefixed. PRI/CHA and
  // EXE/LUX are added only when they describe the service being booked.
  const prefixes = [parts.mode === 'SIC' ? '' : parts.mode, parts.serviceTier]
    .filter(Boolean)
    .join('-');
  const prefix = prefixes ? `${prefixes}-` : '';
  return `${prefix}${customerCode}${compactDate(parts.departureDate)}-${String(parts.sequence).padStart(5, '0')}`;
}

export function isCanonicalBookingCode(value: string): boolean {
  return /^(?:(?:PRI|CHA)-)?(?:(?:EXE|LUX)-)?[A-Z0-9]{3}\d{6}-\d{5}$/i.test(value.trim());
}

export function toOnePayTxnReference(orderId: string): string {
  return orderId.replace(/[^a-zA-Z0-9]/g, '');
}

export interface OpsTourCodeParts {
  productCode: string;
  boatCode: string;
  departureDate: string;
  departureTime?: string;
  includeTime?: boolean;
}

/**
 * Follows the current OPE route.boat.date pattern. A time suffix is added only
 * when the same product and boat already have a different departure that day.
 * Existing OPE codes are kept unchanged.
 */
export function formatOpsTourCode(parts: OpsTourCodeParts): string {
  const productCode = parts.productCode.trim().toUpperCase();
  const boatCode = parts.boatCode.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '');
  if (!/^[A-Z0-9]{2,12}$/.test(productCode)) throw new Error('Tour Code cần mã sản phẩm hợp lệ.');
  if (!/^[A-Z0-9]{2,12}$/.test(boatCode)) throw new Error('Tour Code cần mã tàu hợp lệ.');
  const date = compactDate(parts.departureDate);
  if (parts.includeTime) {
    if (!parts.departureTime || !/^\d{2}:\d{2}$/.test(parts.departureTime)) throw new Error('Tour Code cần giờ khởi hành hợp lệ.');
    return `${productCode}.${boatCode}.${date}.${parts.departureTime.replace(':', '')}`;
  }
  return `${productCode}.${boatCode}.${date}`;
}

export function customerCodeOptions(category: string): ReadonlyArray<{ name: string; category: string; id: string }> {
  if (category === 'Khách lẻ') return [{ name: 'Khách lẻ / FIT', category: 'B2C', id: 'FIT' }];
  if (category === 'TA/DMC' || category === 'OTA') {
    return customerCodeDirectory.filter(row => row.category === category);
  }
  if (category === 'Unclassified') return [];
  return customerCodeDirectory;
}

export function channelForSource(source: string): BookingSourceChannel {
  if (source === 'SALES') return 'SALES';
  if (source === 'WEBSITE') return 'WEB';
  return 'OTHER';
}
