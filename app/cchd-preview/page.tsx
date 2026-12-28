import { notFound } from 'next/navigation';
import {
  getCchdPreviewLiveStatus,
  isCchdPreviewLiveEnabled,
} from '@/lib/cchd-preview-live';

export const dynamic = 'force-dynamic';

const card = {
  padding: 22,
  background: '#fffdfa',
  border: '1px solid #e8e0db',
  borderRadius: 14,
};

export default async function CchdPreviewPage() {
  if (!isCchdPreviewLiveEnabled()) notFound();

  let status: Awaited<ReturnType<typeof getCchdPreviewLiveStatus>> | null = null;
  let connectionError = false;
  try {
    status = await getCchdPreviewLiveStatus();
  } catch {
    connectionError = true;
  }

  return (
    <main style={{ minHeight: '100vh', padding: '40px 20px', background: '#f7f3ef', color: '#282321', fontFamily: 'Arial, sans-serif' }}>
      <section style={{ maxWidth: 900, margin: '0 auto' }}>
        <p style={{ color: '#61261f', fontWeight: 700, letterSpacing: '.12em', fontSize: 12 }}>SAIGON RIVER STAR · PREVIEW TEST</p>
        <h1 style={{ margin: '12px 0 8px', font: '500 34px/1.15 Georgia, serif' }}>Củ Chi Tunnels · Half Day booking flow</h1>
        <p style={{ margin: 0, color: '#746b66', lineHeight: 1.65 }}>Rà soát hai lựa chọn ăn trưa và quy tắc mở No Lunch theo Series trong môi trường Preview riêng.</p>

        <div style={{ ...card, marginTop: 24, borderColor: '#efd8ae', background: '#fffaf0' }}>
          <strong style={{ color: '#715014' }}>Chỉ đọc trong giai đoạn test</strong>
          <p style={{ margin: '8px 0 0', color: '#746b66', fontSize: 13, lineHeight: 1.6 }}>
            Trang này không mở ngày bán, không tạo đơn, không gửi email và không khởi tạo thanh toán. Dữ liệu hiển thị chỉ là số liệu tổng hợp, không gồm tên hoặc thông tin liên hệ của khách.
          </p>
        </div>

        {connectionError || !status ? (
          <section style={{ ...card, marginTop: 16 }}>
            <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>Chưa đọc được nguồn mirror</h2>
            <p style={{ margin: 0, color: '#746b66', fontSize: 13, lineHeight: 1.6 }}>
              Hệ thống giữ trạng thái đóng. Kiểm tra cấu hình Workload Identity Federation, quyền Viewer của service account trên mirror và các biến Preview.
            </p>
          </section>
        ) : (
          <>
            <section style={{ ...card, marginTop: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: 17 }}>Kết quả kết nối live</h2>
                <span style={{ padding: '6px 10px', borderRadius: 999, background: status.sourceStatus === 'connected' ? '#e7f2eb' : '#fff0ec', color: status.sourceStatus === 'connected' ? '#2b6c4f' : '#9b392d', fontSize: 12, fontWeight: 700 }}>
                  {status.sourceStatus === 'connected' ? 'Đã đọc được mirror' : 'Cấu trúc nguồn cần rà soát'}
                </span>
              </div>
              <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, margin: '20px 0 0' }}>
                <div><dt style={{ color: '#817873', fontSize: 12 }}>Dòng Sales cho CCHL</dt><dd style={{ margin: '5px 0 0', fontSize: 23, fontWeight: 700 }}>{status.matchingSalesRows}</dd></div>
                <div><dt style={{ color: '#817873', fontSize: 12 }}>Confirmed, ngày hợp lệ</dt><dd style={{ margin: '5px 0 0', fontSize: 23, fontWeight: 700 }}>{status.confirmedRowsWithValidDates}</dd></div>
                <div><dt style={{ color: '#817873', fontSize: 12 }}>New Request</dt><dd style={{ margin: '5px 0 0', fontSize: 23, fontWeight: 700 }}>{status.newRequestRows}</dd></div>
                <div><dt style={{ color: '#817873', fontSize: 12 }}>Dòng Ops departure đọc được</dt><dd style={{ margin: '5px 0 0', fontSize: 23, fontWeight: 700 }}>{status.operationsDepartureRows}</dd></div>
              </dl>
              <p style={{ margin: '18px 0 0', paddingTop: 14, borderTop: '1px solid #eee5df', color: '#746b66', fontSize: 12 }}>Lần đọc gần nhất: {new Date(status.syncedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</p>
            </section>

            <section style={{ ...card, marginTop: 16 }}>
              <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>Trạng thái booking website</h2>
              <p style={{ margin: 0, color: '#9b392d', fontWeight: 700 }}>Chưa có ngày mở bán · Booking và thanh toán đang tắt</p>
              <p style={{ margin: '9px 0 0', color: '#746b66', fontSize: 13, lineHeight: 1.6 }}>{status.reason}</p>
              <p style={{ margin: '12px 0 0', color: '#746b66', fontSize: 12 }}>Ngày website đang mở: {status.publicDates.length}</p>
            </section>

            <section style={{ ...card, marginTop: 16 }}>
              <h2 style={{ margin: '0 0 12px', fontSize: 17 }}>Meal options · No Lunch gate</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                <div style={{ padding: 16, border: '1px solid #61261f', borderRadius: 11, background: '#fff7f1' }}>
                  <strong style={{ color: '#61261f' }}>With Lunch · CCHL</strong>
                  <p style={{ margin: '7px 0 0', fontSize: 13, color: '#746b66', lineHeight: 1.55 }}>Existing booking product. Public date release remains controlled by the booking schedule and Ops allocation.</p>
                </div>
                <div style={{ padding: 16, border: '1px solid #e8e0db', borderRadius: 11, background: '#faf8f6' }}>
                  <strong>Without Lunch · CCHO</strong>
                  <p style={{ margin: '7px 0 0', fontSize: 13, color: '#746b66', lineHeight: 1.55 }}>{status.noLunchSeriesGate.reason}</p>
                  <p style={{ margin: '8px 0 0', fontSize: 12, fontWeight: 700, color: status.noLunchSeriesGate.eligibleDates.length ? '#2b6c4f' : '#9b392d' }}>
                    {status.noLunchSeriesGate.confirmedSeriesBookings} confirmed Series booking(s) · {status.noLunchSeriesGate.eligibleDates.length} eligible date(s)
                  </p>
                </div>
              </div>
              {status.noLunchSeriesGate.eligibleDates.length > 0 && (
                <p style={{ margin: '12px 0 0', color: '#746b66', fontSize: 12 }}>Eligible Series dates: {status.noLunchSeriesGate.eligibleDates.join(', ')}</p>
              )}
              <p style={{ margin: '12px 0 0', paddingTop: 12, borderTop: '1px solid #eee5df', color: '#817873', fontSize: 12, lineHeight: 1.55 }}>
                No Lunch mở ngày khi có Series được Confirmed, Booking Segment ghi Series và Củ Chi product/date hợp lệ. Sau OPE handover, hệ thống đối chiếu Booking Code và Departure Date ở Ops. Booking/payment vẫn tắt trong Preview.
              </p>
            </section>
          </>
        )}

        <section style={{ ...card, marginTop: 16 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 17 }}>Platform flow map</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
            {[
              ['1 · Webflow', 'Tour CMS, story and Book Now link pass the stable tourId.'],
              ['2 · Vercel booking', 'Loads product details, dates and availability. Validates before checkout.'],
              ['3 · Airtable', 'Tours, TourDates and Orders are current website sources.'],
              ['4 · Sales + Ops', 'Sales confirms and tags Series. Ops confirms the handed-over departure and vessel.'],
              ['5 · Read-only mirror', 'Preview reads approved booking/slot fields through short-lived OIDC access.'],
            ].map(([title, description]) => (
              <div key={title} style={{ padding: 14, border: '1px solid #e8e0db', borderRadius: 10, background: '#fffdfa' }}>
                <strong style={{ color: '#61261f', fontSize: 13 }}>{title}</strong>
                <p style={{ margin: '6px 0 0', color: '#746b66', fontSize: 12, lineHeight: 1.5 }}>{description}</p>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 14, padding: 14, borderRadius: 10, background: '#fffaf0', color: '#746b66', fontSize: 12, lineHeight: 1.6 }}>
            <strong style={{ color: '#715014' }}>Important mapping gap</strong>
            <p style={{ margin: '5px 0 0' }}>Website `OrderID` and Sales `Booking Code` are different identifiers. A future single funnel needs a source-prefixed cross-reference and one transaction-capable slot service. The mirror does not write back or reserve seats.</p>
          </div>
          <p style={{ margin: '12px 0 0', color: '#817873', fontSize: 11, lineHeight: 1.6 }}>
            Field-by-field mapping, status rules, security scope and the release checklist are in <code>docs/SGRS_PLATFORM_FLOW_MAP.md</code> in the booking repository.
          </p>
        </section>

        <p style={{ marginTop: 20, color: '#817873', fontSize: 11, lineHeight: 1.6 }}>
          Work remains in Vercel Preview. Webflow menu order is saved as an unpublished Designer draft. Production site, public dates, Sales/Ops forms and payment flows are unchanged.
        </p>
      </section>
    </main>
  );
}
