-- Add lightweight event-card image assets without changing the detail-page cover URL.
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS cover_card_image text,
  ADD COLUMN IF NOT EXISTS cover_blur text;

COMMENT ON COLUMN public.events.cover_card_image IS 'Optimized ~640px event cover used in discovery cards; cover_image remains the full detail-page image.';
COMMENT ON COLUMN public.events.cover_blur IS 'Tiny base64 data URL used as the event-card blur placeholder.';
