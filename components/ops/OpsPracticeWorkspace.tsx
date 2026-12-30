'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';

type ProductCode = 'CCHL' | 'CCHO';
type BookingStatus = 'NEW_REQUEST' | 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'DONE';
type BookingMode = 'SIC' | 'PRIVATE' | 'CHARTER';

interface PracticeDeparture {
  id: string;
  productCode: ProductCode;
  date: string;
  mealOption: 'WITH_LUNCH' | 'NO_LUNCH';
  retailBoatCode: string;
  capacity: number;
  seriesConfirmed: boolean;
  seriesBookingCode: string;
  seriesBoatCode: string;
  practiceStatus: 'DRAFT' | 'READY' | 'ARCHIVED';
  confirmedPax: number;
  remainingSeats: number;
}

interface PracticeBooking {
  id: string;
  departureId: string;
  sourceType: 'TA_DMC' | 'WEBSITE' | 'SALES_MANUAL';
  customerCategory: 'B2B' | 'B2C' | 'B2B2C' | 'UNCLASSIFIED';
  bookingMode: BookingMode;
  productCode: ProductCode;
  date: string;
  passengerCount: number;
  status: BookingStatus;
}

interface PracticeSnapshot {
  departures: PracticeDeparture[];
  bookings: PracticeBooking[];
  auditEvents: Array<{ id: string; eventType: string; entityId: string; occurredAt: string; result: string; details: string }>;
  syncedAt: string;
}

const panelStyle = { padding: 20, border: '1px solid #e8e0db', borderRadius: 12, background: '#fffdfa' } as const;
const inputStyle = { width: '100%', height: 40, padding: '0 10px', border: '1px solid #ded4cd', borderRadius: 7, background: '#fff', color: '#282321', fontSize: 13 } as const;
const labelStyle = { display: 'block', margin: '12px 0 5px', color: '#5f5752', fontSize: 12, fontWeight: 700 } as const;
const primaryButtonStyle = { marginTop: 16, padding: '11px 14px', border: 0, borderRadius: 8, color: '#fff', background: '#61261f', fontWeight: 700, cursor: 'pointer' } as const;

function productLabel(product: ProductCode) {
  return product === 'CCHO' ? 'Củ Chi Half Day · No Lunch' : 'Củ Chi Half Day · With Lunch';
}

function statusLabel(status: BookingStatus) {
  const labels: Record<BookingStatus, string> = {
    NEW_REQUEST: 'New Request', PENDING: 'Pending', CONFIRMED: 'Confirmed', CANCELLED: 'Cancelled', DONE: 'Done',
  };
  return labels[status];
}

function sourceLabel(source: PracticeBooking['sourceType']) {
  if (source === 'TA_DMC') return 'TA / DMC';
  if (source === 'WEBSITE') return 'Website';
  return 'Sales manual';
}

export default function OpsPracticeWorkspace() {
  const [snapshot, setSnapshot] = useState<PracticeSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [productCode, setProductCode] = useState<ProductCode>('CCHL');
  const [seriesConfirmed, setSeriesConfirmed] = useState(false);
  const [bookingMode, setBookingMode] = useState<BookingMode>('SIC');
  const [selectedDepartureId, setSelectedDepartureId] = useState('');
  const [bookingProduct, setBookingProduct] = useState<ProductCode>('CCHL');
  const [bookingDate, setBookingDate] = useState('');
  const [bookingStatus, setBookingStatus] = useState<BookingStatus>('CONFIRMED');

  const activeDepartures = useMemo(
    () => (snapshot?.departures ?? []).filter(row => row.practiceStatus !== 'ARCHIVED'),
    [snapshot],
  );

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/ops/practice', { cache: 'no-store' });
      const payload = await response.json() as { ok?: boolean; snapshot?: PracticeSnapshot; error?: string };
      if (!response.ok || !payload.snapshot) throw new Error(payload.error || 'Không đọc được kho luyện tập');
      setSnapshot(payload.snapshot);
      if (!selectedDepartureId && payload.snapshot.departures.length) {
        const first = payload.snapshot.departures.find(row => row.practiceStatus !== 'ARCHIVED');
        if (first) {
          setSelectedDepartureId(first.id);
          setBookingProduct(first.productCode);
          setBookingDate(first.date);
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không đọc được kho luyện tập');
    } finally {
      setLoading(false);
    }
  }, [selectedDepartureId]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadSnapshot(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadSnapshot]);

  async function submit(payload: Record<string, unknown>): Promise<boolean> {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/ops/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json() as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) throw new Error(result.error || 'Không lưu được dữ liệu luyện tập');
      setNotice('Đã lưu vào kho luyện tập. Dữ liệu vận hành không thay đổi.');
      await loadSnapshot();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không lưu được dữ liệu luyện tập');
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function createDeparture(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const hasSeries = formData.get('seriesConfirmed') === 'on';
    const saved = await submit({
      kind: 'departure',
      productCode,
      date: String(formData.get('date') || ''),
      retailBoatCode: String(formData.get('retailBoatCode') || '').trim(),
      capacity: Number(formData.get('capacity') || 30),
      seriesConfirmed: hasSeries,
      seriesBookingCode: hasSeries ? String(formData.get('seriesBookingCode') || '').trim() : '',
      seriesBoatCode: hasSeries ? String(formData.get('seriesBoatCode') || '').trim() : '',
    });
    if (!saved) return;
    form.reset();
    setProductCode('CCHL');
    setSeriesConfirmed(false);
  }

  async function createBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const mode = bookingMode;
    const departure = activeDepartures.find(row => row.id === selectedDepartureId);
    const saved = await submit({
      kind: 'booking',
      departureId: mode === 'SIC' ? selectedDepartureId : '',
      sourceType: String(formData.get('sourceType') || 'SALES_MANUAL'),
      customerCategory: String(formData.get('customerCategory') || 'UNCLASSIFIED'),
      bookingMode: mode,
      productCode: mode === 'SIC' && departure ? departure.productCode : bookingProduct,
      date: mode === 'SIC' && departure ? departure.date : String(formData.get('date') || ''),
      passengerCount: Number(formData.get('passengerCount') || 1),
      status: String(formData.get('status') || 'NEW_REQUEST'),
    });
    if (!saved) return;
    form.reset();
    setBookingMode('SIC');
    if (activeDepartures[0]) {
      setSelectedDepartureId(activeDepartures[0].id);
      setBookingProduct(activeDepartures[0].productCode);
      setBookingDate(activeDepartures[0].date);
    }
  }

  const confirmedBookings = (snapshot?.bookings ?? []).filter(row => row.status === 'CONFIRMED').length;
  const totalBookings = snapshot?.bookings.length ?? 0;
  const totalPax = activeDepartures.reduce((sum, row) => sum + row.confirmedPax, 0);

  return (
    <div style={{ display: 'grid', gap: 15 }}>
      <section style={{ ...panelStyle, borderColor: '#efd8ae', background: '#fffaf0' }}>
        <strong style={{ color: '#715014', fontSize: 13 }}>Khu luyện tập Preview</strong>
        <p style={{ margin: '7px 0 0', color: '#746b66', fontSize: 12, lineHeight: 1.6 }}>
          Dữ liệu ở đây chỉ là dữ liệu giả. Excel Sales và Ops tiếp tục là nguồn chuẩn. Kho này không mở ngày bán, không ghi vào workbook nguồn, mirror, Airtable, website booking hoặc payment. Không nhập PII của khách.
        </p>
        <p style={{ margin: '6px 0 0', color: '#746b66', fontSize: 11, lineHeight: 1.55 }}>
          Bản sandbox chưa kiểm thử khả năng giữ slot đồng thời. Không dùng kết quả này làm căn cứ xác nhận booking hoặc capacity thật.
        </p>
      </section>

      {error && <div role="alert" style={{ ...panelStyle, padding: 13, color: '#963c32', background: '#fff0ed', borderColor: '#ecc9c2', fontSize: 12 }}>{error}</div>}
      {notice && <div role="status" style={{ ...panelStyle, padding: 13, color: '#2b6c4f', background: '#e9f5ed', borderColor: '#c8e3d1', fontSize: 12 }}>{notice}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        {[
          ['Chuyến luyện tập', activeDepartures.length],
          ['Booking luyện tập', totalBookings],
          ['Confirmed demo', confirmedBookings],
          ['Pax đã xác nhận', totalPax],
        ].map(([label, value]) => (
          <div key={String(label)} style={{ ...panelStyle, padding: 14 }}>
            <div style={{ color: '#756c67', fontSize: 11 }}>{label}</div>
            <div style={{ marginTop: 6, color: '#61261f', font: '500 25px/1.1 Georgia, serif' }}>{value}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 14 }}>
        <form onSubmit={createDeparture} style={panelStyle}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Tạo chuyến retail giả lập</h2>
          <label style={labelStyle} htmlFor="practice-product">Sản phẩm</label>
          <select id="practice-product" value={productCode} onChange={event => setProductCode(event.target.value as ProductCode)} style={inputStyle}>
            <option value="CCHL">CCHL · With Lunch</option>
            <option value="CCHO">CCHO · No Lunch</option>
          </select>
          <label style={labelStyle} htmlFor="practice-departure-date">Ngày đi</label>
          <input id="practice-departure-date" name="date" type="date" required style={inputStyle} />
          <label style={labelStyle} htmlFor="practice-retail-boat">Tàu retail riêng</label>
          <input id="practice-retail-boat" name="retailBoatCode" placeholder="Practice Boat B" maxLength={40} required style={inputStyle} />
          <label style={labelStyle} htmlFor="practice-capacity">Capacity demo, tối đa 30 khách</label>
          <input id="practice-capacity" name="capacity" type="number" min={1} max={30} defaultValue={30} required style={inputStyle} />
          <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 8 }}>
            <input name="seriesConfirmed" type="checkbox" checked={seriesConfirmed} onChange={event => setSeriesConfirmed(event.target.checked)} />
            Series Confirmed trong ngày
          </label>
          {seriesConfirmed && <>
            <label style={labelStyle} htmlFor="practice-series-code">Mã Series giả</label>
            <input id="practice-series-code" name="seriesBookingCode" defaultValue="PRACTICE-SERIES-001" required style={inputStyle} />
            <label style={labelStyle} htmlFor="practice-series-boat">Tàu Series</label>
            <input id="practice-series-boat" name="seriesBoatCode" defaultValue="Practice Boat A" required style={inputStyle} />
          </>}
          <button type="submit" disabled={saving} style={{ ...primaryButtonStyle, opacity: saving ? .65 : 1 }}>Tạo chuyến</button>
          <p style={{ margin: '9px 0 0', color: '#847a74', fontSize: 10, lineHeight: 1.5 }}>No Lunch yêu cầu Series Confirmed và tàu Series khác tàu retail. Mỗi ngày có tối đa một lựa chọn retail.</p>
        </form>

        <form onSubmit={createBooking} style={panelStyle}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Thêm booking giả lập</h2>
          <label style={labelStyle} htmlFor="practice-mode">Booking mode</label>
          <select id="practice-mode" value={bookingMode} onChange={event => {
            const nextMode = event.target.value as BookingMode;
            setBookingMode(nextMode);
            if (nextMode !== 'SIC') setBookingStatus('NEW_REQUEST');
          }} style={inputStyle}>
            <option value="SIC">SIC retail</option>
            <option value="PRIVATE">Private</option>
            <option value="CHARTER">Charter</option>
          </select>
          {bookingMode === 'SIC' ? <>
            <label style={labelStyle} htmlFor="practice-departure-select">Chuyến retail</label>
            <select id="practice-departure-select" value={selectedDepartureId} onChange={event => {
              const departure = activeDepartures.find(row => row.id === event.target.value);
              setSelectedDepartureId(event.target.value);
              if (departure) { setBookingProduct(departure.productCode); setBookingDate(departure.date); }
            }} required style={inputStyle}>
              <option value="">{loading ? 'Đang tải...' : 'Chọn chuyến'}</option>
              {activeDepartures.map(row => <option key={row.id} value={row.id}>{row.date} · {productLabel(row.productCode)} · còn {row.remainingSeats}</option>)}
            </select>
          </> : <>
            <label style={labelStyle} htmlFor="practice-request-product">Sản phẩm request</label>
            <select id="practice-request-product" value={bookingProduct} onChange={event => setBookingProduct(event.target.value as ProductCode)} style={inputStyle}>
              <option value="CCHL">CCHL · With Lunch</option><option value="CCHO">CCHO · No Lunch</option>
            </select>
            <label style={labelStyle} htmlFor="practice-request-date">Ngày khách yêu cầu</label>
            <input id="practice-request-date" name="date" type="date" value={bookingDate} onChange={event => setBookingDate(event.target.value)} required style={inputStyle} />
          </>}
          <label style={labelStyle} htmlFor="practice-source">Nguồn</label>
          <select id="practice-source" name="sourceType" style={inputStyle}>
            <option value="TA_DMC">TA / DMC</option><option value="WEBSITE">Website</option><option value="SALES_MANUAL">Sales manual</option>
          </select>
          <label style={labelStyle} htmlFor="practice-category">Customer category</label>
          <select id="practice-category" name="customerCategory" style={inputStyle}>
            <option value="B2B">B2B</option><option value="B2C">B2C</option><option value="B2B2C">B2B2C</option><option value="UNCLASSIFIED">Unclassified</option>
          </select>
          <label style={labelStyle} htmlFor="practice-status">Booking status</label>
          <select id="practice-status" name="status" value={bookingStatus} onChange={event => setBookingStatus(event.target.value as BookingStatus)} style={inputStyle}>
            <option value="NEW_REQUEST">New Request</option><option value="PENDING">Pending</option><option value="CONFIRMED">Confirmed</option><option value="CANCELLED">Cancelled</option><option value="DONE">Done</option>
          </select>
          <label style={labelStyle} htmlFor="practice-pax">Tổng hành khách, gồm infant</label>
          <input id="practice-pax" name="passengerCount" type="number" min={1} max={30} defaultValue={2} required style={inputStyle} />
          <button type="submit" disabled={saving || (bookingMode === 'SIC' && !selectedDepartureId)} style={{ ...primaryButtonStyle, opacity: saving ? .65 : 1 }}>Thêm booking</button>
          <p style={{ margin: '9px 0 0', color: '#847a74', fontSize: 10, lineHeight: 1.5 }}>
            New Request và Pending không trừ slot. Private / Charter được lưu như request chưa phân bổ, không gắn vào retail SIC.
          </p>
        </form>
      </div>

      <section style={{ ...panelStyle, padding: 0, overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', padding: '15px 17px', borderBottom: '1px solid #e8e0db' }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Chuyến luyện tập</h2>
          <button type="button" onClick={() => void loadSnapshot()} disabled={loading} style={{ border: '1px solid #e8e0db', borderRadius: 7, background: '#fff', color: '#61261f', padding: '8px 10px', fontWeight: 700, cursor: 'pointer' }}>Làm mới</button>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', minWidth: 850, borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr style={{ background: '#f6f0eb', textAlign: 'left' }}>{['Practice ID', 'Ngày', 'Sản phẩm', 'Series', 'Tàu retail', 'Đã xác nhận', 'Còn chỗ', 'Trạng thái'].map(text => <th key={text} style={{ padding: 10, whiteSpace: 'nowrap' }}>{text}</th>)}</tr></thead>
            <tbody>
              {activeDepartures.map(row => <tr key={row.id} style={{ borderTop: '1px solid #eee8e3' }}>
                <td style={{ padding: 10, fontWeight: 700 }}>{row.id}</td><td style={{ padding: 10 }}>{row.date}</td><td style={{ padding: 10 }}>{productLabel(row.productCode)}</td>
                <td style={{ padding: 10 }}>{row.seriesConfirmed ? `Confirmed · ${row.seriesBoatCode}` : 'Không có'}</td><td style={{ padding: 10 }}>{row.retailBoatCode}</td>
                <td style={{ padding: 10 }}>{row.confirmedPax} / {row.capacity}</td><td style={{ padding: 10 }}>{row.remainingSeats}</td><td style={{ padding: 10 }}>{row.practiceStatus}</td>
              </tr>)}
              {!activeDepartures.length && <tr><td colSpan={8} style={{ padding: 18, color: '#847a74' }}>{loading ? 'Đang tải dữ liệu...' : 'Chưa có chuyến luyện tập.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section style={{ ...panelStyle, padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '15px 17px', borderBottom: '1px solid #e8e0db' }}><h2 style={{ margin: 0, fontSize: 15 }}>Booking luyện tập</h2></div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', minWidth: 900, borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr style={{ background: '#f6f0eb', textAlign: 'left' }}>{['Practice ID', 'Nguồn', 'Customer category', 'Mode', 'Sản phẩm / ngày', 'Pax', 'Status', 'Phân bổ'].map(text => <th key={text} style={{ padding: 10, whiteSpace: 'nowrap' }}>{text}</th>)}</tr></thead>
            <tbody>
              {(snapshot?.bookings ?? []).slice().reverse().map(row => <tr key={row.id} style={{ borderTop: '1px solid #eee8e3' }}>
                <td style={{ padding: 10, fontWeight: 700 }}>{row.id}</td><td style={{ padding: 10 }}>{sourceLabel(row.sourceType)}</td><td style={{ padding: 10 }}>{row.customerCategory}</td><td style={{ padding: 10 }}>{row.bookingMode}</td>
                <td style={{ padding: 10 }}>{productLabel(row.productCode)}<div style={{ color: '#847a74', fontSize: 10 }}>{row.date}</div></td><td style={{ padding: 10 }}>{row.passengerCount}</td><td style={{ padding: 10 }}>{statusLabel(row.status)}</td>
                <td style={{ padding: 10 }}>{row.departureId ? row.departureId : 'Chưa phân bổ'}</td>
              </tr>)}
              {!snapshot?.bookings.length && <tr><td colSpan={8} style={{ padding: 18, color: '#847a74' }}>Chưa có booking luyện tập.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
