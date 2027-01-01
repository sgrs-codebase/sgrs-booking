import { notFound } from 'next/navigation';
import {
  getCurrentOpsSession,
  isOpsAuthConfigured,
  isOpsLivePilotEnabled,
  isOpsLivePilotUserAllowed,
  isOpsPracticeEnabled,
  isOpsPracticeUserAllowed,
  isOpsPortalEnabled,
} from '@/lib/ops-auth';
import { getOpsFunnelSnapshot, type OpsFunnelBooking, type OpsFunnelSource } from '@/lib/ops-funnel';

export const dynamic = 'force-dynamic';

const cardStyle = {
  padding: 22,
  background: '#fffdfa',
  border: '1px solid #e8e0db',
  borderRadius: 14,
};

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse' as const,
  fontSize: 12,
  minWidth: 900,
};

function sourceLabel(source: OpsFunnelSource['status']) {
  if (source === 'connected') return { text: 'Đã kết nối', color: '#2b6c4f' };
  if (source === 'error') return { text: 'Cần kiểm tra', color: '#a33c2f' };
  return { text: 'Chưa cấu hình', color: '#9d6b16' };
}

function linkageLabel(linkage: OpsFunnelBooking['linkage']) {
  const labels: Record<OpsFunnelBooking['linkage'], string> = {
    REQUEST_ONLY: 'Request · chưa giữ slot',
    SALES_AUTHORITY: 'Sales đang quản lý',
    MATCHED_TO_OPS: 'Đã khớp Sales ↔ Ops',
    HANDOVER_MISSING_OPS: 'Thiếu / lệch đối soát',
    OPS_BEFORE_HANDOVER: 'Ops có trước handover',
    OPS_ONLY: 'Chỉ có trong Ops',
    WEB_ORDER_UNCROSSREFERENCED: 'Website · chưa nối Sales Code',
    RELEASED: 'Đã kết thúc / hủy',
  };
  return labels[linkage];
}

function formatDate(value: string | null, raw: string) {
  return value || raw || '—';
}

function vietnamToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function Metric({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div style={{ padding: '15px 16px', border: '1px solid #eee6e1', borderRadius: 10, background: '#fff' }}>
      <div style={{ color: '#756c67', fontSize: 11, lineHeight: 1.4 }}>{label}</div>
      <div style={{ marginTop: 6, color: '#61261f', font: '500 25px/1.1 Georgia, serif' }}>{value}</div>
      {note && <div style={{ marginTop: 5, color: '#847a74', fontSize: 10 }}>{note}</div>}
    </div>
  );
}

export default async function OpsPortalPage() {
  if (!isOpsPortalEnabled()) notFound();

  const session = await getCurrentOpsSession();
  const authConfigured = isOpsAuthConfigured();
  const snapshot = session ? await getOpsFunnelSnapshot() : null;
  const today = vietnamToday();
  const visibleBookings = snapshot?.bookings
    .filter(row => row.linkage !== 'RELEASED')
    .sort((a, b) => {
      const aDate = a.departureDate;
      const bDate = b.departureDate;
      const aBucket = !aDate ? 1 : aDate >= today ? 0 : 2;
      const bBucket = !bDate ? 1 : bDate >= today ? 0 : 2;
      if (aBucket !== bBucket) return aBucket - bBucket;
      if (!aDate || !bDate) return (aDate || a.departureDateRaw).localeCompare(bDate || b.departureDateRaw);
      return aBucket === 2 ? bDate.localeCompare(aDate) : aDate.localeCompare(bDate);
    })
    .slice(0, 150) ?? [];
  const cuChiDates = snapshot?.websiteDates.filter(row => row.productCode === 'CCHL' || row.productCode === 'CCHO') ?? [];
  const nightTourDates = snapshot?.websiteDates.filter(row => row.productCode === 'SGRN') ?? [];

  return (
    <main style={{
      minHeight: '100vh',
      padding: '42px 20px 64px',
      background: '#f7f3ef',
      color: '#282321',
      fontFamily: 'Arial, sans-serif',
    }}>
      <section style={{ maxWidth: 1280, margin: '0 auto' }}>
        <p style={{ color: '#61261f', fontWeight: 700, letterSpacing: '.12em', fontSize: 12 }}>
          SAIGON RIVER STAR · INTERNAL
        </p>

        {!session ? (
          <div style={{ ...cardStyle, maxWidth: 520, margin: '70px auto 0', padding: 36 }}>
            <p style={{ margin: '0 0 8px', color: '#61261f', fontSize: 11, fontWeight: 700, letterSpacing: '.13em' }}>
              SGRS OPERATIONS
            </p>
            <h1 style={{ margin: 0, font: '500 32px/1.2 Georgia, serif' }}>Đăng nhập portal</h1>
            <p style={{ color: '#7f7773', lineHeight: 1.6, fontSize: 14 }}>
              Dùng tài khoản Google Workspace được SGRS cho phép. Giai đoạn đầu chỉ hiển thị thông tin booking và slot.
            </p>
            {authConfigured ? (
              <a href="/api/ops-auth/start" style={{
                display: 'block', marginTop: 22, padding: '14px 18px', borderRadius: 9,
                color: '#fff', background: '#61261f', textAlign: 'center',
                textDecoration: 'none', fontWeight: 700,
              }}>
                Tiếp tục với Google Workspace
              </a>
            ) : (
              <div style={{ marginTop: 22, padding: 14, borderRadius: 9, color: '#715014', background: '#fff5df', fontSize: 13, lineHeight: 1.55 }}>
                Google OAuth chưa được cấu hình. Portal đang đóng luồng đăng nhập cho tới khi SGRS thiết lập client và danh sách tài khoản được phép.
              </div>
            )}
            <p style={{ margin: '18px 0 0', color: '#7f7773', fontSize: 11, lineHeight: 1.55 }}>
              Không nhập mật khẩu Google trong portal. Google xử lý đăng nhập và chỉ trả về email đã xác minh.
            </p>
          </div>
        ) : (
          <>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20, margin: '24px 0' }}>
              <div>
                <h1 style={{ margin: 0, font: '500 32px/1.2 Georgia, serif' }}>Booking Data Funnel</h1>
                <p style={{ margin: '8px 0 0', color: '#7f7773', fontSize: 13 }}>
                  Sales → Operations → Website · Đăng nhập với {session.email}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
                {isOpsLivePilotEnabled() && isOpsLivePilotUserAllowed(session.email) && <a href="/ops/entry" style={{ padding: '10px 14px', borderRadius: 8, background: '#61261f', color: '#fff', textDecoration: 'none', fontWeight: 700, fontSize: 12 }}>Nhập booking pilot</a>}
                {isOpsPracticeEnabled() && isOpsPracticeUserAllowed(session.email) && <a href="/ops/practice" style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid #e8e0db', background: '#fffdfa', color: '#61261f', textDecoration: 'none', fontWeight: 700, fontSize: 12 }}>Khu luyện tập</a>}
                <a href="/ops" style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid #e8e0db', background: '#fffdfa', color: '#61261f', textDecoration: 'none', fontWeight: 700, fontSize: 12 }}>
                  Đồng bộ lại
                </a>
                <form method="post" action="/api/ops-auth/logout">
                  <button type="submit" style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid #e8e0db', background: '#fffdfa', color: '#61261f', fontWeight: 700 }}>
                    Đăng xuất
                  </button>
                </form>
              </div>
            </header>

            <div style={{ ...cardStyle, marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 16 }}>Tình trạng nguồn dữ liệu</h2>
                  <p style={{ margin: '5px 0 0', color: '#847a74', fontSize: 11 }}>Đọc mới lúc {snapshot ? new Date(snapshot.checkedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—'}</p>
                </div>
                <a href="/api/ops/sources" style={{ color: '#61261f', fontWeight: 700, fontSize: 11 }}>API kiểm tra nguồn</a>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 11, marginTop: 14 }}>
                {snapshot?.sources.map(source => {
                  const state = sourceLabel(source.status);
                  return (
                    <div key={source.key} style={{ padding: 13, border: '1px solid #e8e0db', borderRadius: 9 }}>
                      <strong style={{ fontSize: 12 }}>{source.label}</strong>
                      <p style={{ margin: '7px 0 0', color: state.color, fontSize: 11, fontWeight: 700 }}>{state.text}</p>
                      <p style={{ margin: '5px 0 0', color: '#7f7773', fontSize: 10, lineHeight: 1.5 }}>
                        {source.rowCount !== undefined ? `${source.rowCount} dòng · ` : ''}{source.detail || 'Đã đọc qua projection giới hạn trường.'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10, marginBottom: 14 }}>
              <Metric label="Sales requests" value={snapshot?.summary.salesRequests ?? 0} note="New Request / Pending" />
              <Metric label="Sales confirmed" value={snapshot?.summary.salesConfirmed ?? 0} />
              <Metric label="Sales ↔ Ops khớp" value={snapshot?.summary.matchedToOps ?? 0} />
              <Metric label="Cần đối soát handover" value={snapshot?.summary.handoverNeedsReview ?? 0} />
              <Metric label="Ops chưa khớp Sales" value={snapshot?.summary.operationsOnly ?? 0} />
              <Metric label="Website orders" value={snapshot?.summary.websiteOrders ?? 0} note="Chưa có cross-reference Sales Code" />
            </div>

            <section style={{ ...cardStyle, marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 14, flexWrap: 'wrap' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 16 }}>Luồng booking hợp nhất</h2>
                  <p style={{ margin: '6px 0 0', color: '#7f7773', fontSize: 11 }}>Tối đa 150 dòng đang hoạt động; bảng không chứa tên, email, điện thoại hoặc hộ chiếu.</p>
                </div>
                <span style={{ color: '#847a74', fontSize: 10 }}>Sales Code và Website Order ID vẫn là hai mã riêng.</span>
              </div>
              <div style={{ marginTop: 13, overflowX: 'auto' }}>
                <table style={tableStyle}>
                  <thead><tr style={{ background: '#f6f0eb', textAlign: 'left' }}>
                    {['Nguồn', 'Booking / Order ID', 'Sản phẩm', 'Ngày đi', 'Pax', 'Kiểu khách', 'Phân khúc', 'Trạng thái liên kết', 'Cảnh báo'].map(label => (
                      <th key={label} style={{ padding: '10px 9px', borderBottom: '1px solid #e8e0db', whiteSpace: 'nowrap' }}>{label}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {visibleBookings.map(row => (
                      <tr key={row.id} style={{ borderBottom: '1px solid #eee8e3', verticalAlign: 'top' }}>
                        <td style={{ padding: '10px 9px', whiteSpace: 'nowrap' }}>{row.source}</td>
                        <td style={{ padding: '10px 9px', whiteSpace: 'nowrap', fontWeight: 700 }}>{row.bookingCode || row.orderId || 'Thiếu mã'}</td>
                        <td style={{ padding: '10px 9px' }}>{row.productCode || '—'}{row.tourCode ? <div style={{ color: '#847a74', fontSize: 10 }}>Tour {row.tourCode}</div> : null}</td>
                        <td style={{ padding: '10px 9px', whiteSpace: 'nowrap' }}>{formatDate(row.departureDate, row.departureDateRaw)}</td>
                        <td style={{ padding: '10px 9px' }}>{row.passengerCount ?? (row.passengerCountRaw || '—')}</td>
                        <td style={{ padding: '10px 9px' }}>{row.customerType || row.customerCategory || '—'}</td>
                        <td style={{ padding: '10px 9px' }}>{row.bookingSegment || row.bookingMode || '—'}</td>
                        <td style={{ padding: '10px 9px', minWidth: 150 }}>{linkageLabel(row.linkage)}</td>
                        <td style={{ padding: '10px 9px', minWidth: 190, color: row.issues.length ? '#a33c2f' : '#847a74' }}>{row.issues.join(' · ') || '—'}</td>
                      </tr>
                    ))}
                    {visibleBookings.length === 0 && <tr><td colSpan={9} style={{ padding: 18, color: '#847a74' }}>Chưa có dữ liệu nguồn để hiển thị.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>

            <section style={{ ...cardStyle, marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>Lịch Củ Chi trên website và điều kiện No Lunch</h2>
              <p style={{ margin: '6px 0 0', color: '#7f7773', fontSize: 11, lineHeight: 1.6 }}>
                Series Confirmed chỉ là điều kiện cần. Portal chưa có trường phân bổ canoe retail/meal option từ Ops, nên không tự mở bán hoặc xác nhận còn chỗ.
              </p>
              {!snapshot?.seriesMarkerConfigured && (
                <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: '#fff5df', color: '#715014', fontSize: 11 }}>
                  Chưa xác minh được cột Booking Segment trong Sales mirror. No Lunch phải giữ đóng trong luồng tự động.
                </div>
              )}
              <div style={{ marginTop: 12, overflowX: 'auto' }}>
                <table style={{ ...tableStyle, minWidth: 760 }}>
                  <thead><tr style={{ background: '#f6f0eb', textAlign: 'left' }}>
                    {['Sản phẩm', 'Ngày / giờ', 'Capacity cấu hình', 'Website orders', 'Pax website', 'Web slot còn*', 'Sales confirmed pax', 'Đã khớp Ops', 'Series confirmed', 'Đánh giá phát hành'].map(label => (
                      <th key={label} style={{ padding: '10px 9px', borderBottom: '1px solid #e8e0db', whiteSpace: 'nowrap' }}>{label}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {cuChiDates.map((row, index) => (
                      <tr key={`${row.tourId}:${row.date}:${row.time}:${index}`} style={{ borderBottom: '1px solid #eee8e3' }}>
                        <td style={{ padding: '10px 9px', fontWeight: 700 }}>{row.productCode}</td>
                        <td style={{ padding: '10px 9px', whiteSpace: 'nowrap' }}>{row.date} · {row.time}</td>
                        <td style={{ padding: '10px 9px' }}>{row.capacity}</td>
                        <td style={{ padding: '10px 9px' }}>{row.activeOrderCount}</td>
                        <td style={{ padding: '10px 9px' }}>{row.occupiedSeats}</td>
                        <td style={{ padding: '10px 9px' }}>{row.remainingSeats}</td>
                        <td style={{ padding: '10px 9px' }}>{row.confirmedSalesPax}</td>
                        <td style={{ padding: '10px 9px' }}>{row.salesOpsMatchedBookings} / {row.confirmedSalesBookings}</td>
                        <td style={{ padding: '10px 9px' }}>{row.productCode === 'CCHO' ? (row.seriesConfirmed ? 'Có' : 'Chưa có') : 'Không áp dụng'}</td>
                        <td style={{ padding: '10px 9px', minWidth: 250 }}>{row.releaseReview}</td>
                      </tr>
                    ))}
                    {cuChiDates.length === 0 && <tr><td colSpan={10} style={{ padding: 18, color: '#847a74' }}>Chưa có TourDate Củ Chi được cấu hình trong website source.</td></tr>}
                  </tbody>
                </table>
              </div>
              <p style={{ margin: '8px 0 0', color: '#847a74', fontSize: 10 }}>* Web slot còn là phép tính riêng trên TourDates và các website order đang giữ chỗ; chưa trừ khách B2B trong Sales/Ops.</p>
            </section>

            <section style={{ ...cardStyle, marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>Saigon River Night Tour · ngày và sức chứa website</h2>
              <p style={{ margin: '6px 0 0', color: '#7f7773', fontSize: 11, lineHeight: 1.6 }}>
                Capacity tối đa 60 khách/ngày cho hai cano, tối đa 30 khách/cano. Bảng này chỉ đối chiếu TourDates và booking website đang giữ chỗ, không tự mở hoặc đóng lịch bán.
              </p>
              <div style={{ marginTop: 12, overflowX: 'auto' }}>
                <table style={{ ...tableStyle, minWidth: 620 }}>
                  <thead><tr style={{ background: '#f6f0eb', textAlign: 'left' }}>
                    {['Ngày / giờ', 'Capacity cấu hình', 'Website orders', 'Pax website đang giữ', 'Web slot còn*'].map(label => (
                      <th key={label} style={{ padding: '10px 9px', borderBottom: '1px solid #e8e0db', whiteSpace: 'nowrap' }}>{label}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {nightTourDates.map((row, index) => (
                      <tr key={`${row.tourId}:${row.date}:${row.time}:${index}`} style={{ borderBottom: '1px solid #eee8e3' }}>
                        <td style={{ padding: '10px 9px', whiteSpace: 'nowrap' }}>{row.date} · {row.time}</td>
                        <td style={{ padding: '10px 9px' }}>{row.capacity}</td>
                        <td style={{ padding: '10px 9px' }}>{row.activeOrderCount}</td>
                        <td style={{ padding: '10px 9px' }}>{row.occupiedSeats}</td>
                        <td style={{ padding: '10px 9px' }}>{row.remainingSeats}</td>
                      </tr>
                    ))}
                    {nightTourDates.length === 0 && <tr><td colSpan={5} style={{ padding: 18, color: '#847a74' }}>Chưa có TourDate Saigon River Night Tour trong website source.</td></tr>}
                  </tbody>
                </table>
              </div>
              <p style={{ margin: '8px 0 0', color: '#847a74', fontSize: 10 }}>* Chưa trừ booking B2B/OTA. Con số này chỉ phục vụ đối soát, chưa phải số chỗ được xác nhận bán.</p>
            </section>

            <div style={{ ...cardStyle, borderColor: '#efd8ae', background: '#fffaf0' }}>
              <strong style={{ color: '#715014', fontSize: 13 }}>Chế độ hiện tại: đối soát chỉ đọc</strong>
              <p style={{ margin: '7px 0 0', color: '#746b66', fontSize: 11, lineHeight: 1.65 }}>
                Đồng bộ này không ghi vào Sales, Ops, Airtable, TourDates hoặc payment; cũng không mở ngày bán. Website availability hiện vẫn do luồng booking hiện hữu quản lý. Để tự động hóa an toàn còn cần cross-reference mã Sales ↔ Order, phân bổ canoe retail rõ ràng và một kho slot dùng chung có kiểm soát ghi đồng thời.
              </p>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
