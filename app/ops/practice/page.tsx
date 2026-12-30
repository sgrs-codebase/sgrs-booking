import { notFound } from 'next/navigation';
import OpsPracticeWorkspace from '@/components/ops/OpsPracticeWorkspace';
import {
  getCurrentOpsSession,
  isOpsAuthConfigured,
  isOpsPracticeEnabled,
  isOpsPracticeUserAllowed,
} from '@/lib/ops-auth';

export const dynamic = 'force-dynamic';

const cardStyle = {
  maxWidth: 1180,
  margin: '0 auto',
  padding: 22,
  border: '1px solid #e8e0db',
  borderRadius: 14,
  background: '#fffdfa',
};

export default async function OpsPracticePage() {
  if (!isOpsPracticeEnabled()) notFound();
  const session = await getCurrentOpsSession();
  const authConfigured = isOpsAuthConfigured();

  return (
    <main style={{ minHeight: '100vh', padding: '34px 18px 60px', background: '#f7f3ef', color: '#282321', fontFamily: 'Arial, sans-serif' }}>
      <section style={cardStyle}>
        <p style={{ margin: 0, color: '#61261f', fontSize: 11, fontWeight: 700, letterSpacing: '.12em' }}>SAIGON RIVER STAR · PREVIEW</p>
        {!session ? (
          <div style={{ maxWidth: 540, margin: '42px auto', padding: 22, border: '1px solid #e8e0db', borderRadius: 12, background: '#fff' }}>
            <h1 style={{ margin: 0, font: '500 28px/1.2 Georgia, serif' }}>Đăng nhập để vào khu luyện tập</h1>
            <p style={{ color: '#7f7773', lineHeight: 1.6, fontSize: 13 }}>Khu này chỉ dành cho tài khoản SGRS đã được cho phép trong Preview.</p>
            {authConfigured ? <a href="/api/ops-auth/start" style={{ display: 'inline-block', marginTop: 12, padding: '11px 14px', borderRadius: 8, background: '#61261f', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>Tiếp tục với Google Workspace</a> : <p style={{ color: '#9d6b16', fontSize: 12 }}>Google OAuth chưa được cấu hình cho Preview.</p>}
          </div>
        ) : !isOpsPracticeUserAllowed(session.email) ? (
          <div role="alert" style={{ marginTop: 26, padding: 15, border: '1px solid #e8c8c2', borderRadius: 9, color: '#963c32', background: '#fff0ed', fontSize: 13 }}>Tài khoản này chưa được cấp quyền vào khu luyện tập.</div>
        ) : (
          <>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', margin: '18px 0 20px' }}>
              <div>
                <h1 style={{ margin: 0, font: '500 30px/1.2 Georgia, serif' }}>Khu luyện tập booking</h1>
                <p style={{ margin: '6px 0 0', color: '#7f7773', fontSize: 12 }}>Đã đăng nhập với {session.email} · chỉ dùng dữ liệu giả</p>
              </div>
              <a href="/ops" style={{ padding: '10px 13px', border: '1px solid #e8e0db', borderRadius: 8, color: '#61261f', background: '#fff', fontSize: 12, fontWeight: 700, textDecoration: 'none' }}>Quay lại tổng quan</a>
            </header>
            <OpsPracticeWorkspace />
          </>
        )}
      </section>
    </main>
  );
}
