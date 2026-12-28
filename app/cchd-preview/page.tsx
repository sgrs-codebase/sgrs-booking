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
        <h1 style={{ margin: '12px 0 8px', font: '500 34px/1.15 Georgia, serif' }}>Củ Chi Tunnels Half Day · With Lunch</h1>
        <p style={{ margin: 0, color: '#746b66', lineHeight: 1.65 }}>Kiểm tra kết nối dữ liệu thật cho sản phẩm CCHL trong môi trường preview riêng.</p>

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
          </>
        )}

        <p style={{ marginTop: 20, color: '#817873', fontSize: 11, lineHeight: 1.6 }}>
          Phạm vi test đang giới hạn ở CCHL (Half Day With Lunch). Củ Chi Half Day No Lunch và các tour khác không bị thay đổi.
        </p>
      </section>
    </main>
  );
}
