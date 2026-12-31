export const dynamic = 'force-dynamic';

export default function NightTourSeedPage() {
  return (
    <main style={{ maxWidth: 520, margin: '60px auto', padding: 24, fontFamily: 'Arial, sans-serif' }}>
      <h1>SGRS Night Tour schedule seed</h1>
      <p>This temporary production utility only ensures the fixed 2027-01-01 to 2027-03-31 schedule at 20:00, up to 60 seats per date.</p>
      <form method="post" action="/api/admin/seed-night-tour-q1">
        <label htmlFor="token">One-time seed token</label>
        <input id="token" name="token" type="password" required autoComplete="off" style={{ display: 'block', width: '100%', margin: '10px 0 16px', padding: 12 }} />
        <button type="submit">Ensure Night Tour dates</button>
      </form>
    </main>
  );
}
