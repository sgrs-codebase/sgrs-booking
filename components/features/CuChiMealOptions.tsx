'use client';

import { useEffect, useState } from 'react';

const WITH_LUNCH_ID = 'cu-chi-binh-duong-half-wl';
const NO_LUNCH_ID = 'cu-chi-binh-duong-half-nl';
const FONT_PRIMARY = "'Mona Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
const FONT_SECONDARY = "var(--font-libre-bodoni), 'Libre Bodoni', Georgia, serif";

interface MealOptionsResponse {
  withLunch?: { tourId: string; configured: boolean; adultPriceVnd: number };
  noLunch?: {
    tourId: string;
    configured: boolean;
    adultPriceVnd: number;
    enabled: boolean;
    eligibleDates: string[];
    reason: string;
  };
  previewOnly?: boolean;
}

interface CuChiMealOptionsProps {
  currentTourId: string;
}

function formatVnd(value: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(value)} VND`;
}

export default function CuChiMealOptions({ currentTourId }: CuChiMealOptionsProps) {
  const [options, setOptions] = useState<MealOptionsResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/cchd/meal-options', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : Promise.reject(new Error('Options unavailable')))
      .then(data => { if (active) setOptions(data as MealOptionsResponse); })
      .catch(() => { if (active) setOptions(null); });
    return () => { active = false; };
  }, []);

  const withLunchPrice = options?.withLunch?.adultPriceVnd ?? 4_300_000;
  const noLunchPrice = options?.noLunch?.adultPriceVnd ?? 4_050_000;
  const noLunchEnabled = options?.noLunch?.enabled === true;
  const noLunchHref = `/booking?tourId=${NO_LUNCH_ID}${options?.previewOnly ? '&flowPreview=1' : ''}`;
  const noLunchReason = options?.noLunch?.reason || 'Không đọc được lịch Series. No Lunch giữ trạng thái đóng.';

  const cardStyle = (selected: boolean, disabled = false): React.CSSProperties => ({
    display: 'block',
    width: '100%',
    padding: '14px 16px',
    border: `1px solid ${selected ? '#61261f' : '#e8e0db'}`,
    borderRadius: 12,
    background: selected ? '#fff7f1' : '#fffdfa',
    color: '#282321',
    textDecoration: 'none',
    opacity: disabled ? 0.72 : 1,
    cursor: disabled ? 'not-allowed' : 'pointer',
    boxSizing: 'border-box',
  });

  return (
    <section aria-label="Cu Chi Half Day meal options" style={{ marginBottom: 16, padding: 18, border: '1px solid #e8e0db', borderRadius: 14, background: '#fffdfa', fontFamily: FONT_PRIMARY }}>
      <div style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0, color: '#61261f', fontFamily: FONT_SECONDARY, fontSize: 18, fontWeight: 700, lineHeight: 1.3 }}>Choose your Cu Chi Half Day option</h2>
        <p style={{ margin: '5px 0 0', color: '#746b66', fontSize: 12, lineHeight: 1.5 }}>The lunch choice is tied to the departure date and boat plan.</p>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
        <a
          href={`/booking?tourId=${WITH_LUNCH_ID}${options?.previewOnly ? '&flowPreview=1' : ''}`}
          aria-current={currentTourId === WITH_LUNCH_ID ? 'true' : undefined}
          style={cardStyle(currentTourId === WITH_LUNCH_ID)}
        >
          <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>With Lunch</span>
          <span style={{ display: 'block', marginTop: 5, color: '#61261f', fontSize: 13, fontWeight: 700 }}>Adult price · {formatVnd(withLunchPrice)}</span>
          <span style={{ display: 'block', marginTop: 5, color: '#746b66', fontSize: 11 }}>Traditional Vietnamese meal at Kawazo or Ben Dinh, depending on the day’s schedule and traffic. Return to Bach Dang Wharf around 1:00 PM.</span>
          {currentTourId === WITH_LUNCH_ID && <span style={{ display: 'inline-block', marginTop: 8, color: '#61261f', fontSize: 10, fontWeight: 700 }}>CURRENT OPTION</span>}
        </a>

        {noLunchEnabled ? (
          <a
            href={noLunchHref}
            aria-current={currentTourId === NO_LUNCH_ID ? 'true' : undefined}
            style={cardStyle(currentTourId === NO_LUNCH_ID)}
          >
            <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>Without Lunch</span>
            <span style={{ display: 'block', marginTop: 5, color: '#61261f', fontSize: 13, fontWeight: 700 }}>Adult price · {formatVnd(noLunchPrice)}</span>
            <span style={{ display: 'block', marginTop: 5, color: '#746b66', fontSize: 11 }}>Depart Cu Chi at 11:00 AM and return to Bach Dang Wharf around 12:00 PM. Only released on confirmed Series dates with a separate retail boat allocation.</span>
            {options?.previewOnly && <span style={{ display: 'inline-block', marginTop: 8, color: '#746b66', fontSize: 10, fontWeight: 700 }}>PREVIEW FLOW · DATE AND CHECKOUT DISABLED</span>}
          </a>
        ) : (
          <div aria-disabled="true" style={cardStyle(false, true)}>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>Without Lunch</span>
          <span style={{ display: 'block', marginTop: 5, color: '#61261f', fontSize: 13, fontWeight: 700 }}>Adult price · {formatVnd(noLunchPrice)}</span>
            <span style={{ display: 'block', marginTop: 5, color: '#746b66', fontSize: 11 }}>{options?.previewOnly ? 'Depart Cu Chi at 11:00 AM and return to Bach Dang Wharf around 12:00 PM.' : noLunchReason}</span>
          </div>
        )}
      </div>
    </section>
  );
}
