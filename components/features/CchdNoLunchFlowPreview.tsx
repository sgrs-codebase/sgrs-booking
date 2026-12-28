'use client';

import { useEffect, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import BookingSteps from '@/components/features/BookingSteps';
import CuChiMealOptions from '@/components/features/CuChiMealOptions';
import TourCard from '@/components/features/TourCard';
import type { Tour } from '@/lib/tours-data';

const NO_LUNCH_ID = 'cu-chi-binh-duong-half-nl';
const BOOKING_STEPS = [
  { id: 1, label: 'Date & Time' },
  { id: 2, label: 'Guests Quantity' },
  { id: 3, label: 'Guest Info' },
  { id: 4, label: 'Payment' },
];

interface CchdNoLunchFlowPreviewProps {
  tour: Tour | null;
}

function CalendarIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M19 4H5C3.895 4 3 4.895 3 6V20C3 21.105 3.895 22 5 22H19C20.105 22 21 21.105 21 20V6C21 4.895 20.105 4 19 4Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 2V6M8 2V6M3 10H21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="16" r="2" fill="currentColor" />
    </svg>
  );
}

export default function CchdNoLunchFlowPreview({ tour }: CchdNoLunchFlowPreviewProps) {
  const [isPreviewOnly, setIsPreviewOnly] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/cchd/meal-options', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : Promise.reject(new Error('Preview check failed')))
      .then(data => { if (active) setIsPreviewOnly(data.previewOnly === true); })
      .catch(() => { if (active) setIsPreviewOnly(false); });
    return () => { active = false; };
  }, []);

  return (
    <div className="booking-page">
      <Navbar />
      <div className="booking-page__body">
        <div className="booking-page__background">
          <aside className="booking-page__sidebar">
            {tour ? (
              <TourCard tour={tour} />
            ) : (
              <section className="tour-card" aria-label="Cu Chi Half Day without lunch">
                <div className="tour-card__content">
                  <div className="tour-card__info-container">
                    <div className="tour-card__info">
                      <span className="tour-card__tag">Speedboat Tour</span>
                      <h1 className="tour-card__title">Cu Chi Tunnels - Binh Duong Half Day without Lunch</h1>
                      <p className="tour-card__subtitle">Unearthing Heritage, Embracing Culture</p>
                    </div>
                    <div className="tour-card__meta">
                      <span className="tour-card__meta-item">Day-tour</span>
                      <span className="tour-card__meta-item">Duration: 4 hours</span>
                    </div>
                  </div>
                </div>
              </section>
            )}
          </aside>

          <main className="booking-page__main">
            <CuChiMealOptions currentTourId={NO_LUNCH_ID} />

            <div className="booking-form" aria-label="No Lunch booking preview">
              <BookingSteps steps={BOOKING_STEPS} currentStep={1} />

              <div className="booking-form__section">
                <div className="date-time-section">
                  <div className="date-time-section__picker">
                    <label className="date-time-section__label">Check availability:</label>
                    <div
                      className="date-time-section__input-wrapper date-time-section__input-wrapper--combined"
                      aria-disabled="true"
                      title="Departure dates are not enabled in this preview"
                      style={{ cursor: 'not-allowed', opacity: 0.62 }}
                    >
                      <div className="date-time-section__display-value">DD/MM/YYYY</div>
                      <div className="date-time-section__departure-display">Departure: 08:00</div>
                      <div className="date-time-section__icon"><CalendarIcon /></div>
                    </div>
                  </div>

                  <div className="date-time-section__footer">
                    <div className="date-time-section__contact-block">
                      <p className="date-time-section__contact-note">
                        To book dates outside of SGRS&apos;s departure schedule, please contact the Sales team for assistance.
                      </p>
                      <div className="date-time-section__contact-pills">
                        <a href="tel:+84983912325" className="date-time-section__contact-pill">Hotline</a>
                        <a href="https://wa.me/84983912325" target="_blank" rel="noopener noreferrer" className="date-time-section__contact-pill">Whatsapp</a>
                        <a href="https://zalo.me/84983912325" target="_blank" rel="noopener noreferrer" className="date-time-section__contact-pill">Zalo</a>
                        <a href="mailto:sales@saigonriverstar.com" className="date-time-section__contact-pill">Email</a>
                      </div>
                    </div>
                    <div className="date-time-section__actions">
                      <button type="button" className="btn-primary" disabled>
                        Continue
                      </button>
                    </div>
                  </div>

                  <p className="booking-form__notice" role="status" style={{ margin: 0, fontSize: 12 }}>
                    {isPreviewOnly === true
                      ? 'Preview flow only. No departure dates, passenger details, bookings, or payments are enabled.'
                      : 'This preview flow is unavailable outside the protected Preview environment.'}
                  </p>
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
