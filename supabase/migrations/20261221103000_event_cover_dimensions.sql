-- Preserve uploaded event artwork proportions for adaptive event and campaign cards.
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS cover_width integer,
  ADD COLUMN IF NOT EXISTS cover_height integer;

COMMENT ON COLUMN public.events.cover_width IS
  'Original pixel width of the uploaded event cover artwork.';
COMMENT ON COLUMN public.events.cover_height IS
  'Original pixel height of the uploaded event cover artwork.';
