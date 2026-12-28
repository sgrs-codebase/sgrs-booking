'use client';

import { useEffect, useState } from 'react';
import Navbar from '@/components/layout/Navbar';

const WITH_LUNCH_ID = 'cu-chi-binh-duong-half-wl';

export default function CchdNoLunchFlowPreview() {
  const [isPreviewOnly, setIsPreviewOnly] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/cchd/meal-options', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : Promise.reject(new Error('Preview check failed')))
      .then(data => { if (active) setIsPreviewOnly(data.previewOnly === true); })
      .catch(() => { if (active) setIsPreviewOnly(false); });
    return () => { active = false; };
  }, []);

  const cardStyle: React.CSSProperties = {
    width: 'min(760px, calc(100% - 32px))',
    margin: '32px auto',
    padding: 24,
    borderRadius: 16,
    border: '1px solid #e8e0db',
    background: '#fffdfa',
    color: '#282321',
  };

  return (
    <div className="booking-page">
      <Navbar />
      <div className="booking-page__body">
        <section style={cardStyle} aria-labelledby="cchd-no-lunch-title">
          <p style={{ margin: '0 0 8px', color: '#61261f', fontSize: 12, fontWeight: 700, letterSpacing: '.08em' }}>
            CỦ CHI TUNNELS · HALF DAY
          </p>
          <h1 id="cchd-no-lunch-title" style={{ margin: '0 0 8px', font: '500 30px/1.2 Georgia, serif' }}>
            Củ Chi Tunnels – Half Day · Without Lunch
          </h1>
          <p style={{ margin: '0 0 18px', color: '#746b66', fontSize: 14, lineHeight: 1.6 }}>
            Travel by SGRS speedboat to the Cu Chi Tunnels and return to Bach Dang Wharf one hour earlier than the With Lunch option.
          </p>

          <div style={{ marginBottom: 18, padding: '16px 18px', borderRadius: 12, background: '#fff7f1', border: '1px solid #ead8cf' }}>
            <div style={{ color: '#61261f', fontSize: 12, fontWeight: 700, letterSpacing: '.04em' }}>ADULT PRICE</div>
            <div style={{ marginTop: 4, color: '#61261f', fontSize: 24, fontWeight: 700 }}>4.050.000 VND</div>
            <div style={{ marginTop: 4, color: '#746b66', fontSize: 12 }}>Lunch is not included in this option.</div>
          </div>

          <h2 style={{ margin: '0 0 10px', color: '#61261f', font: '600 19px/1.3 Georgia, serif' }}>Half-day itinerary</h2>
          <ol style={{ margin: 0, padding: 0, listStyle: 'none', borderLeft: '1px solid #d8c2b8' }}>
            {[
              ['7:45 AM', 'Riverside welcome at Bach Dang Wharf'],
              ['8:00 AM', 'Cruise along the Saigon River by speedboat'],
              ['9:30 AM', 'Arrive at the Cu Chi Tunnels'],
              ['11:00 AM', 'Depart Cu Chi for Saigon'],
              ['Around 12:00 PM', 'Arrive back at Bach Dang Wharf'],
            ].map(([time, activity]) => (
              <li key={time} style={{ position: 'relative', margin: '0 0 12px 14px', paddingLeft: 8 }}>
                <span aria-hidden="true" style={{ position: 'absolute', left: -19, top: 5, width: 8, height: 8, borderRadius: '50%', background: '#61261f' }} />
                <strong style={{ color: '#61261f', fontSize: 13 }}>{time}</strong>
                <span style={{ display: 'block', marginTop: 2, color: '#514944', fontSize: 13, lineHeight: 1.5 }}>{activity}</span>
              </li>
            ))}
          </ol>

          {isPreviewOnly === true ? (
            <div role="status" style={{ marginTop: 18, padding: 14, borderRadius: 10, background: '#f5f1ed', color: '#514944', fontSize: 12, lineHeight: 1.6 }}>
              <strong style={{ color: '#61261f' }}>Preview flow only.</strong> This page demonstrates the No Lunch product choice and return time. No departure dates, passenger details, booking records, or payments are enabled yet.
            </div>
          ) : (
            <div role="status" style={{ marginTop: 18, padding: 14, borderRadius: 10, background: '#f5f1ed', color: '#514944', fontSize: 12, lineHeight: 1.6 }}>
              This demo page is available only in the protected Preview environment. No booking can be made here.
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 20 }}>
            <a href={`/booking?tourId=${WITH_LUNCH_ID}${isPreviewOnly ? '&flowPreview=1' : ''}`} className="btn-primary" style={{ display: 'inline-block', textDecoration: 'none' }}>
              Compare With Lunch · 4.300.000 VND
            </a>
            <button type="button" disabled style={{ border: '1px solid #d8c2b8', borderRadius: 30, padding: '11px 18px', background: '#f2efec', color: '#837a75', cursor: 'not-allowed' }}>
              Departure dates unavailable in preview
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
