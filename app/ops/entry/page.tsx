import { notFound } from 'next/navigation';
import OpsLivePilotWorkspace from '@/components/ops/OpsLivePilotWorkspace';
import {
  getCurrentOpsSession,
  isOpsAuthConfigured,
  isOpsLivePilotEnabled,
  isOpsLivePilotUserAllowed,
  canManagePilotBoatAllocation,
} from '@/lib/ops-auth';

export const dynamic = 'force-dynamic';

const cardStyle = { maxWidth: 1280, margin: '0 auto', padding: 22, border: '1px solid #e8e0db', borderRadius: 14, background: '#fffdfa' };

export default async function OpsEntryPage() {
  if (!isOpsLivePilotEnabled()) notFound();
  const session = await getCurrentOpsSession();
  return (
    <main style={{ minHeight: '100vh', padding: '34px 18px 60px', background: '#f7f3ef', color: '#282321', fontFamily: 'Arial, sans-serif' }}>
      <section style={cardStyle}>
        <p style={{ margin: 0, color: '#61261f', fontSize: 11, fontWeight: 700, letterSpacing: '.12em' }}>SAIGON RIVER STAR · PREVIEW PILOT</p>
        {!session ? (
          <div style={{ maxWidth: 540, margin: '42px auto', padding: 22, border: '1px solid #e8e0db', borderRadius: 12, background: '#fff' }}>
            <h1 style={{ margin: 0, font: '500 28px/1.2 Georgia, serif' }}>Đăng nhập để nhập booking pilot</h1>
            <p style={{ color: '#7f7773', lineHeight: 1.6, fontSize: 13 }}>Chỉ tài khoản SGRS được cho phép trong Preview mới truy cập được.</p>
            {isOpsAuthConfigured() ? <a href="/api/ops-auth/start" style={{ display: 'inline-block', marginTop: 12, padding: '11px 14px', borderRadius: 8, background: '#61261f', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>Tiếp tục với Google Workspace</a> : <p style={{ color: '#9d6b16', fontSize: 12 }}>Google OAuth chưa được cấu hình cho Preview.</p>}
          </div>
        ) : !isOpsLivePilotUserAllowed(session.email) ? (
          <div role="alert" style={{ marginTop: 26, padding: 15, border: '1px solid #e8c8c2', borderRadius: 9, color: '#963c32', background: '#fff0ed', fontSize: 13 }}>Tài khoản này chưa được cấp quyền nhập pilot.</div>
        ) : (
          <>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', margin: '18px 0 20px' }}>
              <div>
                <h1 style={{ margin: 0, font: '500 30px/1.2 Georgia, serif' }}>Nhập liệu booking pilot</h1>
                <p style={{ margin: '6px 0 0', color: '#7f7773', fontSize: 12 }}>Đăng nhập với {session.email}</p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <a href="/ops" style={{ padding: '10px 13px', border: '1px solid #e8e0db', borderRadius: 8, color: '#61261f', background: '#fff', fontSize: 12, fontWeight: 700, textDecoration: 'none' }}>Tổng quan</a>
                <form method="post" action="/api/ops-auth/logout"><button type="submit" style={{ padding: '10px 13px', border: '1px solid #e8e0db', borderRadius: 8, color: '#61261f', background: '#fff', fontSize: 12, fontWeight: 700 }}>Đăng xuất</button></form>
              </div>
            </header>
            <OpsLivePilotWorkspace canManageBoatAllocation={canManagePilotBoatAllocation(session.email)} />
          </>
        )}
      </section>
    </main>
  );
}
