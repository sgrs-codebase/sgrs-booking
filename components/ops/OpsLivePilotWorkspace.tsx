'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';

type ProductCode = 'CCBD' | 'CCHL' | 'CCHO' | 'VSTA';
type BookingStatus = 'NEW_REQUEST' | 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'DONE';
type SourceSystem = 'SALES' | 'WEBSITE' | 'MANUAL';
type SourceCategory = 'TA/DMC' | 'OTA' | 'Corporate' | 'Overseas Agent' | 'Concierge/Affiliates' | 'Khách lẻ' | 'Unclassified';
type BookingSegment = 'SERIES' | 'NON_SERIES' | 'UNCLASSIFIED';
type AllocationStatus = 'DRAFT' | 'CONFIRMED' | 'REVIEW_REQUIRED' | 'CLOSED';
type AllocationMode = 'RETAIL' | 'SERIES_PRIVATE' | 'CHARTER' | 'OTHER';
type ExcelSyncStatus = 'NOT_COPIED' | 'COPIED' | 'MATCHED' | 'MISMATCH';

interface PilotBooking {
  id: string; version: number; sourceSystem: SourceSystem; sourceBookingRef: string; sourceCategory: SourceCategory;
  customerType: 'B2B' | 'B2C' | 'B2B2C' | 'UNCLASSIFIED'; operatingModeRaw: string; operatingMode: string;
  productCode: ProductCode; bookingSegment: BookingSegment; status: BookingStatus; passengerCount: number;
  serviceDate: string; departureTime: string; handoverStatus: 'PENDING' | 'HANDED_OVER'; handoverDate: string;
  tourCode: string; boatType: string; excelSyncStatus: ExcelSyncStatus; createdAt: string; updatedAt: string;
}
interface PilotDeparture {
  id: string; productCode: ProductCode; serviceDate: string; departureTime: string; mealOption: 'WITH_LUNCH' | 'NO_LUNCH' | '';
  allocationMode: AllocationMode; boatCode: string; capacityLimit: number; hasConfirmedSeries: boolean; seriesBookingCode: string;
  seriesBoatCode: string; allocationStatus: AllocationStatus; sourceTourCode: string; excelSyncStatus: ExcelSyncStatus; createdAt: string; updatedAt: string;
}
interface PilotSnapshot { bookings: PilotBooking[]; departures: PilotDeparture[]; auditEvents: Array<{ id: string; entityType: string; entityId: string; eventType: string; occurredAt: string; result: string; details: string }>; syncedAt: string }

interface BookingForm {
  sourceSystem: SourceSystem; sourceBookingRef: string; sourceCategory: SourceCategory; operatingModeRaw: string;
  productCode: ProductCode; bookingSegment: BookingSegment; status: BookingStatus; passengerCount: number;
  serviceDate: string; departureTime: string; handoverStatus: 'PENDING' | 'HANDED_OVER'; handoverDate: string;
  tourCode: string; boatType: string; excelSyncStatus: ExcelSyncStatus;
}
interface DepartureForm {
  productCode: ProductCode; serviceDate: string; departureTime: string; allocationMode: AllocationMode; boatCode: string;
  capacityLimit: number; hasConfirmedSeries: boolean; seriesBookingCode: string; seriesBoatCode: string;
  allocationStatus: AllocationStatus; sourceTourCode: string; excelSyncStatus: ExcelSyncStatus;
}

const panel = { padding: 18, border: '1px solid #e8e0db', borderRadius: 12, background: '#fffdfa' } as const;
const input = { width: '100%', minHeight: 40, padding: '8px 10px', border: '1px solid #ded4cd', borderRadius: 7, background: '#fff', color: '#282321', fontSize: 13, boxSizing: 'border-box' as const };
const label = { display: 'block', margin: '12px 0 5px', color: '#5f5752', fontSize: 12, fontWeight: 700 } as const;
const button = { padding: '10px 13px', border: 0, borderRadius: 8, color: '#fff', background: '#61261f', fontSize: 12, fontWeight: 700, cursor: 'pointer' } as const;
const initialBooking: BookingForm = {
  sourceSystem: 'SALES', sourceBookingRef: '', sourceCategory: 'TA/DMC', operatingModeRaw: 'SIC', productCode: 'CCHL',
  bookingSegment: 'UNCLASSIFIED', status: 'NEW_REQUEST', passengerCount: 0, serviceDate: '', departureTime: '',
  handoverStatus: 'PENDING', handoverDate: '', tourCode: '', boatType: '', excelSyncStatus: 'NOT_COPIED',
};
const initialDeparture: DepartureForm = {
  productCode: 'CCHL', serviceDate: '', departureTime: '08:00', allocationMode: 'RETAIL', boatCode: '', capacityLimit: 30,
  hasConfirmedSeries: false, seriesBookingCode: '', seriesBoatCode: '', allocationStatus: 'DRAFT', sourceTourCode: '', excelSyncStatus: 'NOT_COPIED',
};
const products: Record<ProductCode, string> = { CCBD: 'Củ Chi · Bình Dương full day', CCHL: 'Củ Chi Half Day · With Lunch', CCHO: 'Củ Chi Half Day · No Lunch', VSTA: 'Vàm Sát · Thạnh An' };
const statusNames: Record<BookingStatus, string> = { NEW_REQUEST: 'New Request', PENDING: 'Pending', CONFIRMED: 'Confirmed', CANCELLED: 'Cancelled', DONE: 'Done' };
const syncNames: Record<ExcelSyncStatus, string> = { NOT_COPIED: 'Chưa nhập Excel', COPIED: 'Đã nhập Excel', MATCHED: 'Đã đối chiếu khớp', MISMATCH: 'Cần xử lý lệch' };
const sourceNames: Record<SourceSystem, string> = { SALES: 'Sales tracker', WEBSITE: 'Website', MANUAL: 'Nhập thủ công' };

function displayDate(value: string) { return value || '—'; }
function localTime(value: string) { return value ? new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—'; }

export default function OpsLivePilotWorkspace() {
  const [snapshot, setSnapshot] = useState<PilotSnapshot | null>(null);
  const [booking, setBooking] = useState<BookingForm>(initialBooking);
  const [departure, setDeparture] = useState<DepartureForm>(initialDeparture);
  const [editingBooking, setEditingBooking] = useState<PilotBooking | null>(null);
  const [editingDeparture, setEditingDeparture] = useState<PilotDeparture | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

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
      const result = await response.json() as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) throw new Error(result.error || 'Không lưu được dữ liệu pilot.');
      setNotice('Đã lưu hồ sơ vào Live Pilot Ledger. Hãy tiếp tục cập nhật Excel theo quy trình hiện tại rồi đánh dấu trạng thái đối chiếu tại đây.');
      await load();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không lưu được dữ liệu pilot.');
      return false;
    } finally { setSaving(false); }
  }

  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await saveRecord({ kind: editingBooking ? 'update-booking' : 'create-booking', ...(editingBooking ? { id: editingBooking.id, expectedVersion: editingBooking.version } : {}), ...booking });
    if (saved) { setBooking(initialBooking); setEditingBooking(null); }
  }

  async function submitDeparture(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await saveRecord({ kind: editingDeparture ? 'update-departure' : 'create-departure', ...(editingDeparture ? { id: editingDeparture.id } : {}), ...departure });
    if (saved) { setDeparture(initialDeparture); setEditingDeparture(null); }
  }

  function editBookingRow(row: PilotBooking) {
    setEditingBooking(row);
    setBooking({
      sourceSystem: row.sourceSystem, sourceBookingRef: row.sourceBookingRef, sourceCategory: row.sourceCategory, operatingModeRaw: row.operatingModeRaw || 'Chưa phân loại',
      productCode: row.productCode, bookingSegment: row.bookingSegment, status: row.status, passengerCount: row.passengerCount,
      serviceDate: row.serviceDate, departureTime: row.departureTime, handoverStatus: row.handoverStatus, handoverDate: row.handoverDate,
      tourCode: row.tourCode, boatType: row.boatType, excelSyncStatus: row.excelSyncStatus,
    });
    document.getElementById('pilot-booking-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function editDepartureRow(row: PilotDeparture) {
    setEditingDeparture(row);
    setDeparture({
      productCode: row.productCode, serviceDate: row.serviceDate, departureTime: row.departureTime, allocationMode: row.allocationMode,
      boatCode: row.boatCode, capacityLimit: row.capacityLimit, hasConfirmedSeries: row.hasConfirmedSeries,
      seriesBookingCode: row.seriesBookingCode, seriesBoatCode: row.seriesBoatCode, allocationStatus: row.allocationStatus,
      sourceTourCode: row.sourceTourCode, excelSyncStatus: row.excelSyncStatus,
    });
    document.getElementById('pilot-departure-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const bookings = snapshot?.bookings ?? [];
  const departures = snapshot?.departures ?? [];
  const confirmedBookings = bookings.filter(row => row.status === 'CONFIRMED').length;
  const outstandingCopy = bookings.filter(row => row.excelSyncStatus === 'NOT_COPIED' || row.excelSyncStatus === 'COPIED').length;

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <section style={{ ...panel, borderColor: '#efd8ae', background: '#fffaf0' }}>
        <strong style={{ color: '#715014', fontSize: 13 }}>Pilot song song với Excel</strong>
        <p style={{ margin: '7px 0 0', color: '#746b66', fontSize: 12, lineHeight: 1.65 }}>
          Nhập booking thật vào portal và tiếp tục ghi Excel Sales/Ops theo quy trình hiện tại. Excel vẫn là nguồn chuẩn trong giai đoạn pilot. Portal không sửa Excel, không mở slot website và không xử lý thanh toán. Không nhập tên, email, điện thoại, hộ chiếu, dị ứng hay ghi chú sức khoẻ của khách.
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
          <p style={{ margin: '5px 0 0', color: '#847a74', fontSize: 11 }}>Nhập mã hiện có của Sales hoặc Website để đối chiếu. Không tạo mã thay cho nguồn.</p>
          <label style={label} htmlFor="pilot-source">Nguồn</label>
          <select id="pilot-source" value={booking.sourceSystem} onChange={event => setBooking({ ...booking, sourceSystem: event.target.value as SourceSystem })} style={input}>
            <option value="SALES">Sales tracker</option><option value="WEBSITE">Website</option><option value="MANUAL">Nhập thủ công</option>
          </select>
          <label style={label} htmlFor="pilot-source-ref">Booking Code / OrderID</label>
          <input id="pilot-source-ref" value={booking.sourceBookingRef} onChange={event => setBooking({ ...booking, sourceBookingRef: event.target.value })} maxLength={100} style={input} placeholder={booking.sourceSystem === 'WEBSITE' ? 'Website OrderID' : 'Mã booking hiện có'} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-category">Nhóm khách</label><select id="pilot-category" value={booking.sourceCategory} onChange={event => setBooking({ ...booking, sourceCategory: event.target.value as SourceCategory })} style={input}>
              {(['TA/DMC', 'OTA', 'Corporate', 'Overseas Agent', 'Concierge/Affiliates', 'Khách lẻ', 'Unclassified'] as SourceCategory[]).map(value => <option key={value}>{value}</option>)}
            </select></div>
            <div><label style={label} htmlFor="pilot-segment">Booking Segment</label><select id="pilot-segment" value={booking.bookingSegment} onChange={event => setBooking({ ...booking, bookingSegment: event.target.value as BookingSegment })} style={input}><option value="UNCLASSIFIED">Chưa phân loại</option><option value="SERIES">Series</option><option value="NON_SERIES">Non-series</option></select></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-mode">Booking mode</label><select id="pilot-mode" value={booking.operatingModeRaw} onChange={event => setBooking({ ...booking, operatingModeRaw: event.target.value })} style={input}><option>SIC</option><option>Charter/Private</option><option>FAM</option><option>Nội bộ</option><option>SIC, FAM</option><option>Chưa phân loại</option></select></div>
            <div><label style={label} htmlFor="pilot-product">Sản phẩm</label><select id="pilot-product" value={booking.productCode} onChange={event => setBooking({ ...booking, productCode: event.target.value as ProductCode })} style={input}>{Object.entries(products).map(([code, name]) => <option key={code} value={code}>{code} · {name}</option>)}</select></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-status">Trạng thái booking</label><select id="pilot-status" value={booking.status} onChange={event => setBooking({ ...booking, status: event.target.value as BookingStatus })} style={input}>{Object.entries(statusNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></div>
            <div><label style={label} htmlFor="pilot-pax">Số hành khách</label><input id="pilot-pax" type="number" min={0} max={999} value={booking.passengerCount} onChange={event => setBooking({ ...booking, passengerCount: Number(event.target.value) })} style={input} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-date">Ngày đi</label><input id="pilot-date" type="date" value={booking.serviceDate} onChange={event => setBooking({ ...booking, serviceDate: event.target.value })} style={input} /></div>
            <div><label style={label} htmlFor="pilot-time">Giờ khởi hành</label><input id="pilot-time" type="time" value={booking.departureTime} onChange={event => setBooking({ ...booking, departureTime: event.target.value })} style={input} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-handover">Handover Ops</label><select id="pilot-handover" value={booking.handoverStatus} onChange={event => setBooking({ ...booking, handoverStatus: event.target.value as BookingForm['handoverStatus'] })} style={input}><option value="PENDING">Chưa handover</option><option value="HANDED_OVER">Đã handover</option></select></div>
            <div><label style={label} htmlFor="pilot-handover-date">Ngày handover</label><input id="pilot-handover-date" type="date" value={booking.handoverDate} onChange={event => setBooking({ ...booking, handoverDate: event.target.value })} style={input} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-tour-code">Tour Code</label><input id="pilot-tour-code" value={booking.tourCode} onChange={event => setBooking({ ...booking, tourCode: event.target.value })} maxLength={80} style={input} /></div>
            <div><label style={label} htmlFor="pilot-boat-type">Boat type</label><input id="pilot-boat-type" value={booking.boatType} onChange={event => setBooking({ ...booking, boatType: event.target.value })} maxLength={80} style={input} /></div>
          </div>
          <label style={label} htmlFor="pilot-excel-sync">Đối chiếu Excel</label>
          <select id="pilot-excel-sync" value={booking.excelSyncStatus} onChange={event => setBooking({ ...booking, excelSyncStatus: event.target.value as ExcelSyncStatus })} style={input}>{Object.entries(syncNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="submit" disabled={saving} style={{ ...button, marginTop: 15, opacity: saving ? .6 : 1 }}>{saving ? 'Đang lưu…' : editingBooking ? 'Lưu cập nhật booking' : 'Lưu booking pilot'}</button>
            {editingBooking && <button type="button" onClick={() => { setEditingBooking(null); setBooking(initialBooking); }} style={{ ...button, marginTop: 15, background: '#776c65' }}>Huỷ sửa</button>}
          </div>
        </form>

        <form id="pilot-departure-form" onSubmit={submitDeparture} style={panel}>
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
            <div><label style={label} htmlFor="pilot-boat-code">Mã / tên tàu</label><input id="pilot-boat-code" value={departure.boatCode} onChange={event => setDeparture({ ...departure, boatCode: event.target.value })} maxLength={80} style={input} /></div>
            <div><label style={label} htmlFor="pilot-capacity">Capacity, tối đa 30</label><input id="pilot-capacity" type="number" min={1} max={30} value={departure.capacityLimit} onChange={event => setDeparture({ ...departure, capacityLimit: Number(event.target.value) })} style={input} /></div>
          </div>
          <label style={label} htmlFor="pilot-allocation-status">Trạng thái allocation</label>
          <select id="pilot-allocation-status" value={departure.allocationStatus} onChange={event => setDeparture({ ...departure, allocationStatus: event.target.value as AllocationStatus })} style={input}><option value="DRAFT">Draft</option><option value="CONFIRMED">Confirmed</option><option value="REVIEW_REQUIRED">Review required</option><option value="CLOSED">Closed</option></select>
          <label style={{ ...label, display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={departure.hasConfirmedSeries} onChange={event => setDeparture({ ...departure, hasConfirmedSeries: event.target.checked })} />Đã xác nhận có đoàn Series trong ngày</label>
          {departure.hasConfirmedSeries && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-series-code">Series Booking Code</label><input id="pilot-series-code" value={departure.seriesBookingCode} onChange={event => setDeparture({ ...departure, seriesBookingCode: event.target.value })} maxLength={100} style={input} /></div>
            <div><label style={label} htmlFor="pilot-series-boat">Tàu Series</label><input id="pilot-series-boat" value={departure.seriesBoatCode} onChange={event => setDeparture({ ...departure, seriesBoatCode: event.target.value })} maxLength={80} style={input} /></div>
          </div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
            <div><label style={label} htmlFor="pilot-tour-source">Tour Code nguồn</label><input id="pilot-tour-source" value={departure.sourceTourCode} onChange={event => setDeparture({ ...departure, sourceTourCode: event.target.value })} maxLength={80} style={input} /></div>
            <div><label style={label} htmlFor="pilot-departure-sync">Đối chiếu Excel</label><select id="pilot-departure-sync" value={departure.excelSyncStatus} onChange={event => setDeparture({ ...departure, excelSyncStatus: event.target.value as ExcelSyncStatus })} style={input}>{Object.entries(syncNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="submit" disabled={saving} style={{ ...button, marginTop: 15, opacity: saving ? .6 : 1 }}>{saving ? 'Đang lưu…' : editingDeparture ? 'Lưu allocation' : 'Lưu ngày / allocation'}</button>
            {editingDeparture && <button type="button" onClick={() => { setEditingDeparture(null); setDeparture(initialDeparture); }} style={{ ...button, marginTop: 15, background: '#776c65' }}>Huỷ sửa</button>}
          </div>
        </form>
      </div>

      <section style={panel}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div><h2 style={{ margin: 0, fontSize: 16 }}>Booking đã nhập</h2><p style={{ margin: '5px 0 0', color: '#847a74', fontSize: 11 }}>Cập nhật gần nhất {localTime(snapshot?.syncedAt || '')}. Danh sách không lưu hoặc hiển thị PII khách.</p></div>
          <button onClick={() => void load()} disabled={loading} style={{ ...button, background: '#fff', color: '#61261f', border: '1px solid #e8e0db' }}>{loading ? 'Đang tải…' : 'Tải lại dữ liệu'}</button>
        </div>
        <div style={{ overflowX: 'auto', marginTop: 12 }}><table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1040, fontSize: 11 }}>
          <thead><tr style={{ background: '#f6f0eb', textAlign: 'left' }}>{['Mã nguồn', 'Nguồn', 'Sản phẩm', 'Ngày / giờ', 'Pax', 'Nhóm khách', 'Mode / segment', 'Status', 'Excel', 'Cập nhật'].map(name => <th key={name} style={{ padding: '9px 8px', whiteSpace: 'nowrap', borderBottom: '1px solid #e8e0db' }}>{name}</th>)}<th style={{ padding: '9px 8px' }}> </th></tr></thead>
          <tbody>{bookings.slice().reverse().map(row => <tr key={row.id} style={{ borderBottom: '1px solid #eee8e3' }}>
            <td style={{ padding: '9px 8px', fontWeight: 700 }}>{row.sourceBookingRef || row.id}</td><td style={{ padding: '9px 8px' }}>{sourceNames[row.sourceSystem]}</td><td style={{ padding: '9px 8px' }}>{products[row.productCode]}</td><td style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>{displayDate(row.serviceDate)} {row.departureTime}</td><td style={{ padding: '9px 8px' }}>{row.passengerCount}</td><td style={{ padding: '9px 8px' }}>{row.sourceCategory} · {row.customerType}</td><td style={{ padding: '9px 8px' }}>{row.operatingModeRaw} · {row.bookingSegment}</td><td style={{ padding: '9px 8px' }}>{statusNames[row.status]}</td><td style={{ padding: '9px 8px' }}>{syncNames[row.excelSyncStatus]}</td><td style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>{localTime(row.updatedAt)}</td><td style={{ padding: '9px 8px' }}><button type="button" onClick={() => editBookingRow(row)} style={{ ...button, padding: '7px 9px' }}>Sửa</button></td>
          </tr>)}{bookings.length === 0 && <tr><td colSpan={11} style={{ padding: 16, color: '#847a74' }}>Chưa có booking pilot.</td></tr>}</tbody>
        </table></div>
      </section>

      <section style={panel}>
        <h2 style={{ margin: 0, fontSize: 16 }}>Ngày / allocation pilot</h2>
        <div style={{ overflowX: 'auto', marginTop: 12 }}><table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900, fontSize: 11 }}>
          <thead><tr style={{ background: '#f6f0eb', textAlign: 'left' }}>{['Sản phẩm', 'Ngày / giờ', 'Mode', 'Tàu retail', 'Capacity', 'Series Confirmed', 'Tàu Series', 'Status', 'Excel', ''].map(name => <th key={name} style={{ padding: '9px 8px', whiteSpace: 'nowrap', borderBottom: '1px solid #e8e0db' }}>{name}</th>)}</tr></thead>
          <tbody>{departures.slice().reverse().map(row => <tr key={row.id} style={{ borderBottom: '1px solid #eee8e3' }}>
            <td style={{ padding: '9px 8px' }}>{products[row.productCode]}</td><td style={{ padding: '9px 8px', whiteSpace: 'nowrap' }}>{row.serviceDate} · {row.departureTime}</td><td style={{ padding: '9px 8px' }}>{row.allocationMode}</td><td style={{ padding: '9px 8px' }}>{row.boatCode || '—'}</td><td style={{ padding: '9px 8px' }}>{row.capacityLimit}</td><td style={{ padding: '9px 8px' }}>{row.hasConfirmedSeries ? `Có · ${row.seriesBookingCode}` : 'Không'}</td><td style={{ padding: '9px 8px' }}>{row.seriesBoatCode || '—'}</td><td style={{ padding: '9px 8px' }}>{row.allocationStatus}</td><td style={{ padding: '9px 8px' }}>{syncNames[row.excelSyncStatus]}</td><td style={{ padding: '9px 8px' }}><button type="button" onClick={() => editDepartureRow(row)} style={{ ...button, padding: '7px 9px' }}>Sửa</button></td>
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
