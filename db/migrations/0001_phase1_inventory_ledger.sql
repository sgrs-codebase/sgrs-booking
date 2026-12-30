-- SGRS Phase 1 shared inventory ledger schema.
-- Prepared locally for review. This file has not been applied to any database.
-- Guest names, contact details, passport data, health notes, and payment card
-- data must remain outside this schema.

BEGIN;

CREATE SCHEMA IF NOT EXISTS sgrs_ops;

CREATE TABLE IF NOT EXISTS sgrs_ops.portal_users (
  user_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  display_name text,
  role text NOT NULL CHECK (role IN ('admin', 'sales', 'ops', 'finance_viewer', 'marketing_viewer', 'manager_viewer')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sgrs_ops.departures (
  departure_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_code text NOT NULL,
  service_date date NOT NULL,
  departure_time time NOT NULL,
  boat_id text NOT NULL,
  allocation_class text NOT NULL CHECK (allocation_class IN ('RETAIL', 'SERIES', 'PRIVATE', 'OTHER')),
  meal_option text CHECK (meal_option IN ('WITH_LUNCH', 'NO_LUNCH')),
  capacity integer NOT NULL CHECK (capacity BETWEEN 0 AND 30),
  public_state text NOT NULL DEFAULT 'DRAFT'
    CHECK (public_state IN ('DRAFT', 'CLOSED', 'OPEN', 'SOLD_OUT', 'BLOCKED', 'COMPLETED')),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  source_system text NOT NULL DEFAULT 'SGRS_OPS',
  source_ref text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (boat_id, service_date, departure_time),
  CHECK (
    (product_code = 'CCHL' AND meal_option = 'WITH_LUNCH')
    OR (product_code = 'CCHO' AND meal_option = 'NO_LUNCH')
    OR (product_code NOT IN ('CCHL', 'CCHO') AND meal_option IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS departures_date_state_idx
  ON sgrs_ops.departures (service_date, public_state, product_code);

CREATE TABLE IF NOT EXISTS sgrs_ops.bookings (
  booking_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_system text NOT NULL CHECK (source_system IN ('SALES', 'WEBSITE', 'OTA', 'MANUAL')),
  source_booking_ref text NOT NULL,
  customer_category_raw text,
  customer_type text CHECK (customer_type IN ('B2B', 'B2C', 'B2B2C', 'UNCLASSIFIED')),
  source_channel text,
  product_code text NOT NULL,
  booking_mode_raw text,
  booking_mode text CHECK (booking_mode IN ('SIC', 'PRIVATE_OR_CHARTER', 'PRIVATE_EXECUTIVE', 'PRIVATE_LUXURY', 'CHARTER', 'CUSTOMIZED', 'FAM', 'INTERNAL', 'UNCLASSIFIED')),
  booking_segment text CHECK (booking_segment IN ('SERIES', 'NON_SERIES', 'UNCLASSIFIED')),
  booking_status text NOT NULL CHECK (booking_status IN ('NEW_REQUEST', 'PENDING', 'CONFIRMED', 'CANCELLED', 'DONE', 'UNCLASSIFIED')),
  payment_status text,
  adults integer NOT NULL DEFAULT 0 CHECK (adults >= 0),
  children integer NOT NULL DEFAULT 0 CHECK (children >= 0),
  infants integer NOT NULL DEFAULT 0 CHECK (infants >= 0),
  seat_count integer GENERATED ALWAYS AS (adults + children + infants) STORED,
  service_date date,
  departure_time time,
  ope_handover text CHECK (ope_handover IN ('PENDING', 'HANDED_OVER', 'UNCLASSIFIED')),
  tour_code text,
  boat_type text,
  source_updated_at timestamptz,
  source_payload_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_system, source_booking_ref)
);

CREATE INDEX IF NOT EXISTS bookings_departure_status_idx
  ON sgrs_ops.bookings (product_code, service_date, booking_status);

CREATE TABLE IF NOT EXISTS sgrs_ops.retail_date_plans (
  retail_date_plan_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_family text NOT NULL CHECK (product_family = 'CCHD'),
  service_date date NOT NULL,
  selected_meal_option text CHECK (selected_meal_option IN ('WITH_LUNCH', 'NO_LUNCH')),
  public_state text NOT NULL DEFAULT 'DRAFT'
    CHECK (public_state IN ('DRAFT', 'CLOSED', 'OPEN', 'BLOCKED')),
  retail_boat_id text,
  series_booking_id uuid REFERENCES sgrs_ops.bookings (booking_id),
  series_boat_id text,
  approved_by uuid REFERENCES sgrs_ops.portal_users (user_id),
  approved_at timestamptz,
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_family, service_date),
  CHECK (public_state <> 'OPEN' OR (selected_meal_option IS NOT NULL AND retail_boat_id IS NOT NULL)),
  CHECK (
    selected_meal_option <> 'NO_LUNCH'
    OR (series_booking_id IS NOT NULL AND series_boat_id IS NOT NULL AND retail_boat_id IS NOT NULL)
  ),
  CHECK (series_boat_id IS NULL OR retail_boat_id IS NULL OR series_boat_id <> retail_boat_id)
);

CREATE INDEX IF NOT EXISTS retail_date_plans_date_state_idx
  ON sgrs_ops.retail_date_plans (service_date, public_state);

CREATE TABLE IF NOT EXISTS sgrs_ops.booking_allocations (
  allocation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES sgrs_ops.bookings (booking_id),
  departure_id uuid NOT NULL REFERENCES sgrs_ops.departures (departure_id),
  allocated_seats integer NOT NULL CHECK (allocated_seats >= 0),
  allocation_state text NOT NULL CHECK (allocation_state IN ('PROPOSED', 'HELD', 'CONFIRMED', 'RELEASED', 'RECONCILIATION_REQUIRED')),
  hold_expires_at timestamptz,
  source_system text NOT NULL,
  source_ref text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_system, source_ref, departure_id)
);

CREATE INDEX IF NOT EXISTS booking_allocations_departure_state_idx
  ON sgrs_ops.booking_allocations (departure_id, allocation_state, hold_expires_at);

CREATE TABLE IF NOT EXISTS sgrs_ops.source_cross_references (
  cross_reference_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES sgrs_ops.bookings (booking_id),
  source_system text NOT NULL CHECK (source_system IN ('SALES', 'WEBSITE', 'OTA', 'MANUAL')),
  source_booking_ref text NOT NULL,
  reason_code text NOT NULL,
  created_by uuid REFERENCES sgrs_ops.portal_users (user_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_system, source_booking_ref)
);

CREATE TABLE IF NOT EXISTS sgrs_ops.integration_events (
  event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  source_system text NOT NULL,
  source_booking_ref text,
  booking_id uuid REFERENCES sgrs_ops.bookings (booking_id),
  departure_id uuid REFERENCES sgrs_ops.departures (departure_id),
  actor_user_id uuid REFERENCES sgrs_ops.portal_users (user_id),
  result text NOT NULL CHECK (result IN ('OK', 'REVIEW_REQUIRED', 'FAILED')),
  error_code text,
  event_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS integration_events_occurred_at_idx
  ON sgrs_ops.integration_events (occurred_at DESC);

CREATE INDEX IF NOT EXISTS integration_events_source_ref_idx
  ON sgrs_ops.integration_events (source_system, source_booking_ref);

CREATE TABLE IF NOT EXISTS sgrs_ops.sync_runs (
  sync_run_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_system text NOT NULL CHECK (source_system IN ('SALES_MIRROR', 'OPS_MIRROR', 'WEBSITE_AIRTABLE')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  result text NOT NULL CHECK (result IN ('RUNNING', 'OK', 'PARTIAL', 'FAILED')),
  rows_seen integer NOT NULL DEFAULT 0 CHECK (rows_seen >= 0),
  rows_added integer NOT NULL DEFAULT 0 CHECK (rows_added >= 0),
  rows_updated integer NOT NULL DEFAULT 0 CHECK (rows_updated >= 0),
  rows_rejected integer NOT NULL DEFAULT 0 CHECK (rows_rejected >= 0),
  error_code text
);

COMMIT;
