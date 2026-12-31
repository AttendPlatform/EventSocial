BEGIN;

ALTER TYPE public.organizer_role ADD VALUE IF NOT EXISTS 'check_in';

COMMIT;
