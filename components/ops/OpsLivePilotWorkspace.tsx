'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { BookingCodeMode, BookingServiceTier, BookingSourceChannel } from '@/lib/booking-code';

type ProductCode = 'CCBD' | 'CCHL' | 'CCHO' | 'VSTA' | 'SGRN';
type BookingStatus = 'NEW_REQUEST' | 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'DONE';
type SourceSystem = 'SALES' | 'WEBSITE' | 'PORTAL' | 'MANUAL';
type SourceCategory = 'TA/DMC' | 'OTA' | 'Corporate' | 'Overseas Agent' | 'Concierge/Affiliates' | 'Khách lẻ' | 'Unclassified';
type BookingSegment = 'SERIES' | 'NON_SERIES' | 'UNCLASSIFIED';
type AllocationStatus = 'DRAFT' | 'CONFIRMED' | 'REVIEW_REQUIRED' | 'CLOSED';
type AllocationMode = 'RETAIL' | 'SERIES_PRIVATE' | 'CHARTER' | 'OTHER';
type ExcelSyncStatus = 'NOT_COPIED' | 'COPIED' | 'MATCHED' | 'MISMATCH';

interface PilotBooking {
  id: string; version: number; sourceSystem: SourceSystem; sourceBookingRef: string; bookingCode: string; sourceChannel: BookingSourceChannel;
  customerCode: string; serviceTier: BookingServiceTier; codeMode: BookingCodeMode; codeAllocationStatus: 'ALLOCATED' | 'LEGACY' | 'PENDING'; sourceCategory: SourceCategory;
  customerType: 'B2B' | 'B2C' | 'B2B2C' | 'UNCLASSIFIED'; operatingModeRaw: string; operatingMode: string;
  productCode: ProductCode; bookingSegment: BookingSegment; status: BookingStatus; passengerCount: number;
  requestDate: string; confirmDate: string;
  serviceDate: string; departureTime: string; handoverStatus: 'PENDING' | 'HANDED_OVER'; handoverDate: string;
  tourCode: string; boatCode: string; boatNote: string; excelSyncStatus: ExcelSyncStatus; createdAt: string; updatedAt: string;
}
interface PilotDeparture {
  id: string; productCode: ProductCode; serviceDate: string; departureTime: string; mealOption: 'WITH_LUNCH' | 'NO_LUNCH' | '';
  allocationMode: AllocationMode; boatCode: string; boatNote: string; capacityLimit: number; hasConfirmedSeries: boolean; seriesBookingCode: string;
  seriesBoatCode: string; seriesBoatNote: string; allocationStatus: AllocationStatus; sourceTourCode: string; excelSyncStatus: ExcelSyncStatus; createdAt: string; updatedAt: string;
}
interface PilotSnapshot { bookings: PilotBooking[]; departures: PilotDeparture[]; auditEvents: Array<{ id: string; entityType: string; entityId: string; eventType: string; occurredAt: string; result: string; details: string }>; customerCodes: Array<{ name: string; category: string; id: string }>; syncedAt: string }

interface BookingForm {
  sourceSystem: SourceSystem; sourceBookingRef: string; sourceChannel: BookingSourceChannel; sourceCategory: SourceCategory;
  customerCode: string; serviceTier: BookingServiceTier; codeMode: BookingCodeMode; operatingModeRaw: string;
  productCode: ProductCode; bookingSegment: BookingSegment; status: BookingStatus; passengerCount: number;
  requestDate: string;
  serviceDate: string; departureTime: string; handoverStatus: 'PENDING' | 'HANDED_OVER'; handoverDate: string;
  tourCode: string; boatCode: string; boatNote: string; excelSyncStatus: ExcelSyncStatus;
}
interface DepartureForm {
  productCode: ProductCode; serviceDate: string; departureTime: string; allocationMode: AllocationMode; boatCode: string; boatNote: string;
  capacityLimit: number; hasConfirmedSeries: boolean; seriesBookingCode: string; seriesBoatCode: string; seriesBoatNote: string;
  allocationStatus: AllocationStatus; sourceTourCode: string; excelSyncStatus: ExcelSyncStatus;
}

const panel = { padding: 18, border: '1px solid #e8e0db', borderRadius: 12, background: '#fffdfa' } as const;
const input = { width: '100%', minHeight: 40, padding: '8px 10px', border: '1px solid #ded4cd', borderRadius: 7, background: '#fff', color: '#282321', fontSize: 13, boxSizing: 'border-box' as const };
const label = { display: 'block', margin: '12px 0 5px', color: '#5f5752', fontSize: 12, fontWeight: 700 } as const;
const button = { padding: '10px 13px', border: 0, borderRadius: 8, color: '#fff', background: '#61261f', fontSize: 12, fontWeight: 700, cursor: 'pointer' } as const;
const initialBooking: BookingForm = {
  sourceSystem: 'PORTAL', sourceBookingRef: '', sourceChannel: 'SALES', sourceCategory: 'TA/DMC', customerCode: '', serviceTier: '', codeMode: 'SIC', operatingModeRaw: 'SIC', productCode: 'CCHL',
  bookingSegment: 'UNCLASSIFIED', status: 'NEW_REQUEST', passengerCount: 0, requestDate: todayInVietnam(), serviceDate: '', departureTime: '',
  handoverStatus: 'PENDING', handoverDate: '', tourCode: '', boatCode: '', boatNote: '', excelSyncStatus: 'NOT_COPIED',
};
const initialDeparture: DepartureForm = {
  productCode: 'CCHL', serviceDate: '', departureTime: '08:00', allocationMode: 'RETAIL', boatCode: '', boatNote: '', capacityLimit: 30,
  hasConfirmedSeries: false, seriesBookingCode: '', seriesBoatCode: '', seriesBoatNote: '', allocationStatus: 'DRAFT', sourceTourCode: '', excelSyncStatus: 'NOT_COPIED',
};
const products: Record<ProductCode, string> = { CCBD: 'Củ Chi · Bình Dương full day', CCHL: 'Củ Chi Half Day · With Lunch', CCHO: 'Củ Chi Half Day · No Lunch', VSTA: 'Vàm Sát · Thạnh An', SGRN: 'Sai Gon River Night Tour' };
const statusNames: Record<BookingStatus, string> = { NEW_REQUEST: 'New Request', PENDING: 'Pending', CONFIRMED: 'Confirmed', CANCELLED: 'Cancelled', DONE: 'Done' };
const syncNames: Record<ExcelSyncStatus, string> = { NOT_COPIED: 'Chưa nhập Excel', COPIED: 'Đã nhập Excel', MATCHED: 'Đã đối chiếu khớp', MISMATCH: 'Cần xử lý lệch' };
const sourceNames: Record<SourceSystem, string> = { SALES: 'Sales tracker', WEBSITE: 'Website', PORTAL: 'Portal', MANUAL: 'Nhập thủ công' };
const channelNames: Record<BookingSourceChannel, string> = { SALES: 'Sales / TA DMC', WEB: 'Website', QR: 'QR / POSM', OTA: 'OTA', CONCIERGE: 'Concierge / affiliate', OTHER: 'Khác' };

function displayDate(value: string) { return value || '—'; }
function localTime(value: string) { return value ? new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—'; }
function todayInVietnam() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}
function boatOptions(current = '') {
  const base = ['SGRS01', 'SGRS02', 'OTHER'];
  return current && !base.includes(current) ? [current, ...base] : base;
}
function boatLabel(code: string) { return code === 'OTHER' ? 'Other · ghi chú nếu cần' : code; }
function customerCodeOptions(snapshot: PilotSnapshot | null, category: SourceCategory) {
  if (category === 'Khách lẻ') return [{ name: 'Khách lẻ / FIT', category: 'B2C', id: 'FIT' }];
  const rows = snapshot?.customerCodes ?? [];
  if (category === 'TA/DMC' || category === 'OTA') return rows.filter(row => row.category === category);
  if (category === 'Unclassified') return [];
  return rows;
}

export default function OpsLivePilotWorkspace({ canManageBoatAllocation }: { canManageBoatAllocation: boolean }) {
  const [snapshot, setSnapshot] = useState<PilotSnapshot | null>(null);
  const [booking, setBooking] = useState<BookingForm>(initialBooking);
  const [departure, setDeparture] = useState<DepartureForm>(initialDeparture);
  const [editingBooking, setEditingBooking] = useState<PilotBooking | null>(null);
  const [editingDeparture, setEditingDeparture] = useState<PilotDeparture | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [requestId, setRequestId] = useState('');
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<BookingStatus | 'ALL'>('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/ops/entry', { cache: 'no-store' });
      const payload = await response.json() as { ok?: boolean; snapshot?: PilotSnapshot; error?: string };
      if (!response.ok || !payload.snapshot) throw new Error(payload.error || 'Không đọc được pilot ledger.');
      setSnapshot(payload.snapshot);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không đọc được pilot ledger.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function saveRecord(payload: Record<string, unknown>) {
    setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/ops/entry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const result = await response.json() as { ok?: boolean; error?: string; booking?: { bookingCode?: string; tourCode?: string } };
      if (!response.ok || !result.ok) throw new Error(result.error || 'Không lưu được dữ liệu pilot.');
      const generatedCodes = [result.booking?.bookingCode && `Booking Code ${result.booking.bookingCode}`, result.booking?.tourCode && `Tour Code ${result.booking.tourCode}`].filter(Boolean).join(' · ');
      setNotice(`Đã lưu hồ sơ${generatedCodes ? ` · ${generatedCodes}` : ''}. Sao chép đúng mã vào Excel Sales/Ops, không tự tạo số thứ tự khác. Booking cũ đã có mã thì giữ nguyên mã cũ.`);
      await load();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không lưu được dữ liệu pilot.');
      return false;
    } finally { setSaving(false); }
  }

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const idempotencyKey = requestId || (window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`);
    if (!editingBooking && !requestId) setRequestId(idempotencyKey);
    const saved = await saveRecord({ kind: editingBooking ? 'update-booking' : 'create-booking', ...(editingBooking ? { id: editingBooking.id, expectedVersion: editingBooking.version } : { requestId: idempotencyKey }), ...booking });
    if (saved) { setBooking(initialBooking); setEditingBooking(null); setRequestId(''); }
  }

  async function submitDeparture(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await saveRecord({ kind: editingDeparture ? 'update-departure' : 'create-departure', ...(editingDeparture ? { id: editingDeparture.id, expectedUpdatedAt: editingDeparture.updatedAt } : {}), ...departure });
    if (saved) { setDeparture(initialDeparture); setEditingDeparture(null); }
  }

  function editBookingRow(row: PilotBooking) {
    setEditingBooking(row);
    setBooking({
      sourceSystem: row.sourceSystem, sourceBookingRef: row.sourceBookingRef, sourceCategory: row.sourceCategory, operatingModeRaw: row.operatingModeRaw || 'Chưa phân loại',
      sourceChannel: row.sourceChannel, customerCode: row.customerCode, serviceTier: row.serviceTier, codeMode: row.codeMode,
      productCode: row.productCode, bookingSegment: row.bookingSegment, status: row.status, passengerCount: row.passengerCount,
      requestDate: row.requestDate, serviceDate: row.serviceDate, departureTime: row.departureTime, handoverStatus: row.handoverStatus, handoverDate: row.handoverDate,
      tourCode: row.tourCode, boatCode: row.boatCode, boatNote: row.boatNote, excelSyncStatus: row.excelSyncStatus,
    });
    document.getElementById('pilot-booking-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function editDepartureRow(row: PilotDeparture) {
    setEditingDeparture(row);
    setDeparture({
      productCode: row.productCode, serviceDate: row.serviceDate, departureTime: row.departureTime, allocationMode: row.allocationMode,
      boatCode: row.boatCode, boatNote: row.boatNote, capacityLimit: row.capacityLimit, hasConfirmedSeries: row.hasConfirmedSeries,
      seriesBookingCode: row.seriesBookingCode, seriesBoatCode: row.seriesBoatCode, seriesBoatNote: row.seriesBoatNote, allocationStatus: row.allocationStatus,
      sourceTourCode: row.sourceTourCode, excelSyncStatus: row.excelSyncStatus,
    });
    document.getElementById('pilot-departure-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const bookings = snapshot?.bookings ?? [];
  const departures = snapshot?.departures ?? [];
  const normalizedBookingSearch = bookingSearch.trim().toLocaleLowerCase();
  const visibleBookings = bookings.filter(row => (bookingStatusFilter === 'ALL' || row.status === bookingStatusFilter) && (!normalizedBookingSearch || [row.bookingCode, row.sourceBookingRef, row.productCode, products[row.productCode]].some(value => value.toLocaleLowerCase().includes(normalizedBookingSearch))));
  const confirmedBookings = bookings.filter(row => row.status === 'CONFIRMED').length;
  const outstandingCopy = bookings.filter(row => row.excelSyncStatus === 'NOT_COPIED' || row.excelSyncStatus === 'COPIED').length;

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <section style={{ ...panel, borderColor: '#efd8ae', background: '#fffaf0' }}>
        <strong style={{ color: '#715014', fontSize: 13 }}>Pilot song song với Excel</strong>
        <p style={{ margin: '7px 0 0', color: '#746b66', fontSize: 12, lineHeight: 1.65 }}>
          Tạo booking mới trong portal trước, sau đó sao chép Booking Code được cấp vào Excel Sales/Ops. Không tự cấp thêm một mã khác trong Excel. Excel vẫn là nguồn chuẩn trong giai đoạn pilot. Website/OTA/QR chưa tự đổ booking vào form này, vì vậy không tạo lại hồ sơ cho đơn đã có ở nguồn. Portal không sửa Excel, không mở slot website và không xử lý thanh toán. Không nhập tên, email, điện thoại, hộ chiếu, dị ứng hay ghi chú sức khoẻ của khách.
        </p>
        <p style={{ margin: '5px 0 0', color: '#746b66', fontSize: 11, lineHeight: 1.55 }}>
          New Request/Pending không giữ chỗ. Series phải do Sales xác nhận rõ. Mỗi canoe tối đa 30 khách. Củ Chi No Lunch chỉ xác nhận khi có Series Confirmed và dùng tàu riêng. Portal pilot chưa khóa slot đồng thời.
        </p>
      </section>

      {error && <div role="alert" style={{ ...panel, padding: 13, color: '#963c32', background: '#fff0ed', borderColor: '#ecc9c2', fontSize: 12 }}>{error}</div>}
      {notice && <div role="status" style={{ ...panel, padding: 13, color: '#2b6c4f', background: '#e9f5ed', borderColor: '#c8e3d1', fontSize: 12 }}>{notice}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        {[
          ['Pilot booking', bookings.length], ['Booking Confirmed', confirmedBookings], ['Chuyến / allocation', departures.length], ['Cần đối chiếu Excel', outstandingCopy],
        ].map(([name, value]) => <div key={String(name)} style={{ ...panel, padding: 14 }}><div style={{ color: '#756c67', fontSize: 11 }}>{name}</div><div style={{ marginTop: 6, color: '#61261f', font: '500 25px/1.1 Georgia, serif' }}>{value}</div></div>)}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 14, alignItems: 'start' }}>
        <form id="pilot-booking-form" onSubmit={submitBooking} style={panel}>
          <h2 style={{ margin: 0, fontSize: 16 }}>{editingBooking ? 'Sửa hồ sơ booking' : 'Thêm booking / request'}</h2>
          <p style={{ margin: '5px 0 0', color: '#847a74', fontSize: 11 }}>Portal tự cấp Booking Code từ bộ số chung. Không nhập tên hoặc thông tin liên hệ của khách.</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-source-channel">Kênh khách đến</label><select id="pilot-source-channel" value={booking.sourceChannel} onChange={event => setBooking({ ...booking, sourceChannel: event.target.value as BookingSourceChannel })} style={input}>{Object.entries(channelNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></div>
            <div><label style={label}>Nơi nhập hồ sơ</label><div style={{ ...input, display: 'flex', alignItems: 'center', background: '#f8f5f2' }}>{sourceNames[booking.sourceSystem]}</div></div>
          </div>
          <label style={label} htmlFor="pilot-source-ref">Mã tham chiếu của kênh nguồn, nếu có</label>
          <input id="pilot-source-ref" value={booking.sourceBookingRef} onChange={event => setBooking({ ...booking, sourceBookingRef: event.target.value })} maxLength={100} style={input} placeholder="Website OrderID, mã xác nhận OTA hoặc mã hồ sơ nguồn" />
          <div style={{ color: '#847a74', fontSize: 10, lineHeight: 1.5, marginTop: 4 }}>Đây là mã do Website, OTA hoặc đối tác cấp. Không nhập SGRS Booking Code hay Tour Code vào đây. Nếu nguồn chưa có mã riêng, để trống. Portal tự cấp Booking Code khi lưu.</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-category">Nhóm khách</label><select id="pilot-category" value={booking.sourceCategory} onChange={event => { const next = event.target.value as SourceCategory; const options = customerCodeOptions(snapshot, next); setBooking({ ...booking, sourceCategory: next, customerCode: options.length === 1 ? options[0].id : '' }); }} style={input}>
              {(['TA/DMC', 'OTA', 'Corporate', 'Overseas Agent', 'Concierge/Affiliates', 'Khách lẻ', 'Unclassified'] as SourceCategory[]).map(value => <option key={value}>{value}</option>)}
            </select></div>
            <div><label style={label} htmlFor="pilot-segment">Booking Segment</label><select id="pilot-segment" value={booking.bookingSegment} onChange={event => setBooking({ ...booking, bookingSegment: event.target.value as BookingSegment })} style={input}><option value="UNCLASSIFIED">Chưa phân loại</option><option value="SERIES">Series</option><option value="NON_SERIES">Non-series</option></select></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-customer-code">Mã khách hàng theo danh mục</label><select id="pilot-customer-code" required value={booking.customerCode} onChange={event => setBooking({ ...booking, customerCode: event.target.value })} style={input}><option value="">Chọn đối tác / FIT</option>{customerCodeOptions(snapshot, booking.sourceCategory).map(row => <option key={`${row.category}-${row.id}`} value={row.id}>{row.id} · {row.name}</option>)}</select></div>
            <div><label style={label} htmlFor="pilot-product">Sản phẩm</label><select id="pilot-product" value={booking.productCode} onChange={event => setBooking({ ...booking, productCode: event.target.value as ProductCode })} style={input}>{Object.entries(products).map(([code, name]) => <option key={code} value={code}>{code} · {name}</option>)}</select></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-code-mode">Mode trong Booking Code</label><select id="pilot-code-mode" value={booking.codeMode} onChange={event => setBooking({ ...booking, codeMode: event.target.value as BookingCodeMode })} style={input}><option value="SIC">SIC</option><option value="PRI">Private</option><option value="CHA">Charter</option></select></div>
            <div><label style={label} htmlFor="pilot-service-tier">Gói dịch vụ</label><select id="pilot-service-tier" value={booking.serviceTier} onChange={event => setBooking({ ...booking, serviceTier: event.target.value as BookingServiceTier })} style={input}><option value="">Không thêm tier</option><option value="EXE">EXE</option><option value="LUX">LUX</option></select></div>
          </div>
          <div style={{ color: '#847a74', fontSize: 10, lineHeight: 1.5 }}>Booking Code sẽ theo dạng {booking.codeMode}-{booking.serviceTier ? `${booking.serviceTier}-` : ''}{booking.customerCode || 'MÃ_KHÁCH'}YYMMDD-xxxxx. Kênh được lưu riêng để QR, OTA và Website cùng dùng bộ số.</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-mode">Operating mode</label><select id="pilot-mode" value={booking.operatingModeRaw} onChange={event => setBooking({ ...booking, operatingModeRaw: event.target.value })} style={input}><option>SIC</option><option>Charter/Private</option><option>FAM</option><option>Nội bộ</option><option>SIC, FAM</option><option>Chưa phân loại</option></select></div>
            <div><label style={label} htmlFor="pilot-status">Trạng thái booking</label><select id="pilot-status" value={booking.status} onChange={event => setBooking({ ...booking, status: event.target.value as BookingStatus })} style={input}>{Object.entries(statusNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-request-date">Ngày nhận request</label><input id="pilot-request-date" type="date" required value={booking.requestDate} onChange={event => setBooking({ ...booking, requestDate: event.target.value })} style={input} /><div style={{ color: '#847a74', fontSize: 10, marginTop: 3 }}>Mặc định hôm nay, có thể chỉnh theo ngày nguồn thực nhận.</div></div>
            <div><label style={label} htmlFor="pilot-pax">Số hành khách</label><input id="pilot-pax" type="number" min={0} max={999} value={booking.passengerCount} onChange={event => setBooking({ ...booking, passengerCount: Number(event.target.value) })} style={input} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-confirm-date">Ngày confirm · tự ghi</label><input id="pilot-confirm-date" type="date" readOnly value={editingBooking?.confirmDate || ''} style={{ ...input, background: '#f8f5f2', color: '#756c67' }} /><div style={{ color: '#847a74', fontSize: 10, marginTop: 3 }}>Ghi nhận khi trạng thái được lưu thành Confirmed.</div></div>
            <div><label style={label} htmlFor="pilot-date">Ngày khởi hành</label><input id="pilot-date" type="date" required value={booking.serviceDate} onChange={event => setBooking({ ...booking, serviceDate: event.target.value })} style={input} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-time">Giờ khởi hành</label><input id="pilot-time" type="time" value={booking.departureTime} onChange={event => setBooking({ ...booking, departureTime: event.target.value })} style={input} /></div>
          </div>
          {canManageBoatAllocation ? <div style={{ marginTop: 13, padding: 12, border: '1px solid #e8e0db', borderRadius: 9, background: '#fbf8f5' }}>
            <h3 style={{ margin: 0, fontSize: 13 }}>Ops phân tàu và handover</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
              <div><label style={label} htmlFor="pilot-booking-boat-code">Mã tàu</label><select id="pilot-booking-boat-code" value={booking.boatCode} onChange={event => setBooking({ ...booking, boatCode: event.target.value, boatNote: event.target.value === 'OTHER' ? booking.boatNote : '' })} style={input}><option value="">Chưa phân tàu</option>{boatOptions(booking.boatCode).map(code => <option key={code} value={code}>{boatLabel(code)}</option>)}</select></div>
              {booking.boatCode === 'OTHER' && <div><label style={label} htmlFor="pilot-booking-boat-note">Ghi chú tàu khác · không bắt buộc</label><input id="pilot-booking-boat-note" value={booking.boatNote} onChange={event => setBooking({ ...booking, boatNote: event.target.value })} maxLength={120} style={input} placeholder="Tên/mô tả tàu" /></div>}
            </div>
            <div style={{ color: '#847a74', fontSize: 10, lineHeight: 1.5, marginTop: 4 }}>SGRS01 và SGRS02 là cano 36 chỗ theo đăng kiểm, giới hạn vận hành tối đa 30 khách mỗi chuyến.</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
              <div><label style={label} htmlFor="pilot-handover">Handover Ops</label><select id="pilot-handover" value={booking.handoverStatus} onChange={event => setBooking({ ...booking, handoverStatus: event.target.value as BookingForm['handoverStatus'] })} style={input}><option value="PENDING">Chưa handover</option><option value="HANDED_OVER">Đã handover</option></select></div>
              <div><label style={label} htmlFor="pilot-handover-date">Ngày handover</label><input id="pilot-handover-date" type="date" value={booking.handoverDate} onChange={event => setBooking({ ...booking, handoverDate: event.target.value })} style={input} /></div>
            </div>
            <div><label style={label}>Tour Code tự động</label><div style={{ ...input, display: 'flex', alignItems: 'center', background: '#f8f5f2', color: '#756c67' }}>{booking.tourCode || (booking.handoverStatus === 'HANDED_OVER' ? 'Sẽ tạo khi lưu handover' : 'Tạo khi handover Ops')}</div></div>
          </div> : <div style={{ marginTop: 10, padding: 10, border: '1px solid #e8e0db', borderRadius: 8, color: '#756c67', background: '#fbf8f5', fontSize: 11 }}>Ops sẽ phân tàu và cập nhật handover sau khi Sales nhập request.</div>}
          <label style={label} htmlFor="pilot-excel-sync">Đối chiếu Excel</label>
          <select id="pilot-excel-sync" value={booking.excelSyncStatus} onChange={event => setBooking({ ...booking, excelSyncStatus: event.target.value as ExcelSyncStatus })} style={input}>{Object.entries(syncNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="submit" disabled={saving} style={{ ...button, marginTop: 15, opacity: saving ? .6 : 1 }}>{saving ? 'Đang lưu…' : editingBooking ? 'Lưu cập nhật booking' : 'Lưu booking pilot'}</button>
            {editingBooking && <button type="button" onClick={() => { setEditingBooking(null); setBooking(initialBooking); }} style={{ ...button, marginTop: 15, background: '#776c65' }}>Huỷ sửa</button>}
          </div>
        </form>

        {canManageBoatAllocation ? <form id="pilot-departure-form" onSubmit={submitDeparture} style={panel}>
          <h2 style={{ margin: 0, fontSize: 16 }}>{editingDeparture ? 'Sửa allocation' : 'Thêm ngày / allocation'}</h2>
          <p style={{ margin: '5px 0 0', color: '#847a74', fontSize: 11 }}>Bản ghi này hỗ trợ đối chiếu vận hành. Không tự mở ngày bán trên website.</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-departure-product">Sản phẩm</label><select id="pilot-departure-product" value={departure.productCode} onChange={event => setDeparture({ ...departure, productCode: event.target.value as ProductCode })} style={input}>{Object.entries(products).map(([code, name]) => <option key={code} value={code}>{code} · {name}</option>)}</select></div>
            <div><label style={label} htmlFor="pilot-allocation-mode">Loại allocation</label><select id="pilot-allocation-mode" value={departure.allocationMode} onChange={event => setDeparture({ ...departure, allocationMode: event.target.value as AllocationMode })} style={input}><option value="RETAIL">Retail</option><option value="SERIES_PRIVATE">Series / Private</option><option value="CHARTER">Charter</option><option value="OTHER">Other</option></select></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-departure-date">Ngày khởi hành</label><input id="pilot-departure-date" type="date" required value={departure.serviceDate} onChange={event => setDeparture({ ...departure, serviceDate: event.target.value })} style={input} /></div>
            <div><label style={label} htmlFor="pilot-departure-time">Giờ khởi hành</label><input id="pilot-departure-time" type="time" required value={departure.departureTime} onChange={event => setDeparture({ ...departure, departureTime: event.target.value })} style={input} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-departure-boat-code">Mã tàu retail</label><select id="pilot-departure-boat-code" value={departure.boatCode} onChange={event => setDeparture({ ...departure, boatCode: event.target.value, boatNote: event.target.value === 'OTHER' ? departure.boatNote : '' })} style={input}><option value="">Chưa phân tàu</option>{boatOptions(departure.boatCode).map(code => <option key={code} value={code}>{boatLabel(code)}</option>)}</select></div>
            <div><label style={label} htmlFor="pilot-capacity">Capacity, tối đa 30</label><input id="pilot-capacity" type="number" min={1} max={30} value={departure.capacityLimit} onChange={event => setDeparture({ ...departure, capacityLimit: Number(event.target.value) })} style={input} /></div>
          </div>
          <div style={{ color: '#847a74', fontSize: 10, lineHeight: 1.5, marginTop: 4 }}>SGRS01 và SGRS02 là cano 36 chỗ theo đăng kiểm, giới hạn vận hành tối đa 30 khách mỗi chuyến.</div>
          {departure.boatCode === 'OTHER' && <div><label style={label} htmlFor="pilot-departure-boat-note">Ghi chú tàu retail khác · không bắt buộc</label><input id="pilot-departure-boat-note" value={departure.boatNote} onChange={event => setDeparture({ ...departure, boatNote: event.target.value })} maxLength={120} style={input} /></div>}
          <label style={label} htmlFor="pilot-allocation-status">Trạng thái allocation</label>
          <select id="pilot-allocation-status" value={departure.allocationStatus} onChange={event => setDeparture({ ...departure, allocationStatus: event.target.value as AllocationStatus })} style={input}><option value="DRAFT">Draft</option><option value="CONFIRMED">Confirmed</option><option value="REVIEW_REQUIRED">Review required</option><option value="CLOSED">Closed</option></select>
          <label style={{ ...label, display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={departure.hasConfirmedSeries} onChange={event => setDeparture({ ...departure, hasConfirmedSeries: event.target.checked })} />Đã xác nhận có đoàn Series trong ngày</label>
          {departure.hasConfirmedSeries && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-series-code">Series Booking Code</label><input id="pilot-series-code" value={departure.seriesBookingCode} onChange={event => setDeparture({ ...departure, seriesBookingCode: event.target.value })} maxLength={100} style={input} /></div>
            <div><label style={label} htmlFor="pilot-series-boat">Mã tàu Series</label><select id="pilot-series-boat" value={departure.seriesBoatCode} onChange={event => setDeparture({ ...departure, seriesBoatCode: event.target.value, seriesBoatNote: event.target.value === 'OTHER' ? departure.seriesBoatNote : '' })} style={input}><option value="">Chọn tàu Series</option>{boatOptions(departure.seriesBoatCode).map(code => <option key={code} value={code}>{boatLabel(code)}</option>)}</select></div>
          </div>}
          {departure.hasConfirmedSeries && departure.seriesBoatCode === 'OTHER' && <div><label style={label} htmlFor="pilot-series-boat-note">Ghi chú tàu Series khác · không bắt buộc</label><input id="pilot-series-boat-note" value={departure.seriesBoatNote} onChange={event => setDeparture({ ...departure, seriesBoatNote: event.target.value })} maxLength={120} style={input} /></div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-tour-source">Tour Code nguồn</label><input id="pilot-tour-source" value={departure.sourceTourCode} onChange={event => setDeparture({ ...departure, sourceTourCode: event.target.value })} maxLength={80} style={input} /></div>
            <div><label style={label} htmlFor="pilot-departure-sync">Đối chiếu Excel</label><select id="pilot-departure-sync" value={departure.excelSyncStatus} onChange={event => setDeparture({ ...departure, excelSyncStatus: event.target.value as ExcelSyncStatus })} style={input}>{Object.entries(syncNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="submit" disabled={saving} style={{ ...button, marginTop: 15, opacity: saving ? .6 : 1 }}>{saving ? 'Đang lưu…' : editingDeparture ? 'Lưu allocation' : 'Lưu ngày / allocation'}</button>
            {editingDeparture && <button type="button" onClick={() => { setEditingDeparture(null); setDeparture(initialDeparture); }} style={{ ...button, marginTop: 15, background: '#776c65' }}>Huỷ sửa</button>}
          </div>
        </form> : <section style={panel}><h2 style={{ margin: 0, fontSize: 16 }}>Phân bổ chuyến do Ops quản lý</h2><p style={{ margin: '6px 0 0', color: '#847a74', fontSize: 11 }}>Ops phụ trách tạo ngày / allocation và phân tàu. Sales có thể theo dõi tình trạng trong danh sách bên dưới.</p></section>}
      </div>

      <section style={panel}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div><h2 style={{ margin: 0, fontSize: 16 }}>Booking đã nhập</h2><p style={{ margin: '5px 0 0', color: '#847a74', fontSize: 11 }}>Cập nhật gần nhất {localTime(snapshot?.syncedAt || '')}. Danh sách không lưu hoặc hiển thị PII khách.</p></div>
          <button onClick={() => void load()} disabled={loading} style={{ ...button, background: '#fff', color: '#61261f', border: '1px solid #e8e0db' }}>{loading ? 'Đang tải…' : 'Tải lại dữ liệu'}</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 9, marginTop: 10 }}>
          <input aria-label="Tìm booking" value={bookingSearch} onChange={event => setBookingSearch(event.target.value)} placeholder="Tìm Booking Code, mã nguồn hoặc tour" style={input} />
          <select aria-label="Lọc trạng thái booking" value={bookingStatusFilter} onChange={event => setBookingStatusFilter(event.target.value as BookingStatus | 'ALL')} style={input}>
            <option value="ALL">Tất cả trạng thái</option>{Object.entries(statusNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
          <div style={{ alignSelf: 'center', color: '#847a74', fontSize: 11 }}>Hiển thị {visibleBookings.length}/{bookings.length} booking</div>
        </div>
        <div style={{ overflowX: 'auto', marginTop: 12 }}><table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1290, fontSize: 11 }}>
          <thead><tr style={{ background: '#f6f0eb', textAlign: 'left' }}>{['Booking Code', 'Mã nguồn', 'Kênh', 'Nguồn nhập', 'Sản phẩm', 'Ngày nhận', 'Ngày confirm', 'Ngày khởi hành / giờ', 'Tàu', 'Pax', 'Nhóm khách', 'Mode / segment', 'Status', 'Excel', 'Cập nhật'].map(name => <th key={name} style={{ padding: '9px 8px', whiteSpace: 'nowrap', borderBottom: '1px solid #e8e0db' }}>{name}</th>)}<th style={{ padding: '9px 8px' }}> </th></tr></thead>
          <tbody>{visibleBookings.slice().reverse().map(row => <tr key={row.id} style={{ borderBottom: '1px solid #eee8e3' }}>
            <td style={{ padding: '9px 8px', fontWeight: 700 }}>{row.bookingCode || 'Mã cũ'}</td><td style={{ padding: '9px 8px' }}>{row.sourceBookingRef || '—'}</td><td style={{ padding: '9px 8px' }}>{channelNames[row.sourceChannel]}</td><td style={{ padding: '9px 8px' }}>{sourceNames[row.sourceSystem]}</td><td style={{ padding: '9px 8px' }}>{products[row.productCode]}</td><td style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>{displayDate(row.requestDate)}</td><td style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>{displayDate(row.confirmDate)}</td><td style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>{displayDate(row.serviceDate)} {row.departureTime}</td><td style={{ padding: '9px 8px' }}>{row.boatCode ? `${row.boatCode}${row.boatNote ? ` · ${row.boatNote}` : ''}` : 'Chưa phân'}</td><td style={{ padding: '9px 8px' }}>{row.passengerCount}</td><td style={{ padding: '9px 8px' }}>{row.sourceCategory} · {row.customerType}</td><td style={{ padding: '9px 8px' }}>{row.operatingModeRaw} · {row.bookingSegment}</td><td style={{ padding: '9px 8px' }}>{statusNames[row.status]}</td><td style={{ padding: '9px 8px' }}>{syncNames[row.excelSyncStatus]}</td><td style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>{localTime(row.updatedAt)}</td><td style={{ padding: '9px 8px' }}><button type="button" onClick={() => editBookingRow(row)} style={{ ...button, padding: '7px 9px' }}>Sửa</button></td>
          </tr>)}{visibleBookings.length === 0 && <tr><td colSpan={16} style={{ padding: 16, color: '#847a74' }}>{bookings.length === 0 ? 'Chưa có booking pilot.' : 'Không có booking khớp bộ lọc.'}</td></tr>}</tbody>
        </table></div>
      </section>

      <section style={panel}>
        <h2 style={{ margin: 0, fontSize: 16 }}>Ngày / allocation pilot</h2>
        <div style={{ overflowX: 'auto', marginTop: 12 }}><table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900, fontSize: 11 }}>
          <thead><tr style={{ background: '#f6f0eb', textAlign: 'left' }}>{['Sản phẩm', 'Ngày / giờ', 'Mode', 'Tàu retail', 'Capacity', 'Series Confirmed', 'Tàu Series', 'Status', 'Excel', ''].map(name => <th key={name} style={{ padding: '9px 8px', whiteSpace: 'nowrap', borderBottom: '1px solid #e8e0db' }}>{name}</th>)}</tr></thead>
          <tbody>{departures.slice().reverse().map(row => <tr key={row.id} style={{ borderBottom: '1px solid #eee8e3' }}>
            <td style={{ padding: '9px 8px' }}>{products[row.productCode]}</td><td style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>{row.serviceDate} · {row.departureTime}</td><td style={{ padding: '9px 8px' }}>{row.allocationMode}</td><td style={{ padding: '9px 8px' }}>{row.boatCode ? `${row.boatCode}${row.boatNote ? ` · ${row.boatNote}` : ''}` : '—'}</td><td style={{ padding: '9px 8px' }}>{row.capacityLimit}</td><td style={{ padding: '9px 8px' }}>{row.hasConfirmedSeries ? `Có · ${row.seriesBookingCode}` : 'Không'}</td><td style={{ padding: '9px 8px' }}>{row.seriesBoatCode ? `${row.seriesBoatCode}${row.seriesBoatNote ? ` · ${row.seriesBoatNote}` : ''}` : '—'}</td><td style={{ padding: '9px 8px' }}>{row.allocationStatus}</td><td style={{ padding: '9px 8px' }}>{syncNames[row.excelSyncStatus]}</td><td style={{ padding: '9px 8px' }}><button type="button" onClick={() => editDepartureRow(row)} style={{ ...button, padding: '7px 9px' }}>Sửa</button></td>
          </tr>)}{departures.length === 0 && <tr><td colSpan={10} style={{ padding: 16, color: '#847a74' }}>Chưa có ngày / allocation pilot.</td></tr>}</tbody>
        </table></div>
      </section>

      <section style={panel}>
        <h2 style={{ margin: 0, fontSize: 16 }}>Nhật ký thay đổi</h2>
        <div style={{ overflowX: 'auto', marginTop: 10 }}><table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 680, fontSize: 11 }}><thead><tr style={{ background: '#f6f0eb', textAlign: 'left' }}>{['Thời gian', 'Loại', 'Mã hồ sơ', 'Thao tác', 'Kết quả', 'Thông tin không định danh'].map(name => <th key={name} style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>{name}</th>)}</tr></thead><tbody>{(snapshot?.auditEvents ?? []).map(row => <tr key={row.id} style={{ borderBottom: '1px solid #eee8e3' }}><td style={{ padding: '8px' }}>{localTime(row.occurredAt)}</td><td style={{ padding: '8px' }}>{row.entityType}</td><td style={{ padding: '8px' }}>{row.entityId}</td><td style={{ padding: '8px' }}>{row.eventType}</td><td style={{ padding: '8px' }}>{row.result}</td><td style={{ padding: '8px' }}>{row.details}</td></tr>)}{!snapshot?.auditEvents.length && <tr><td colSpan={6} style={{ padding: 14, color: '#847a74' }}>Chưa có sự kiện.</td></tr>}</tbody></table></div>
      </section>
    </div>
  );
}
