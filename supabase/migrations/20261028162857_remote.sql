BEGIN;

DROP POLICY IF EXISTS "Users can remove their own participation" ON public.event_participants;

REVOKE ALL PRIVILEGES ON TABLE public.event_participants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.event_participants TO authenticated;
GRANT INSERT ON TABLE public.event_participants TO anon;

CREATE INDEX IF NOT EXISTS idx_events_status_start_at ON public.events(status, start_at);
CREATE INDEX IF NOT EXISTS idx_events_category_id ON public.events(category_id);
CREATE INDEX IF NOT EXISTS idx_events_is_online ON public.events(is_online);
CREATE INDEX IF NOT EXISTS idx_events_city ON public.events(city);
DROP INDEX IF EXISTS public.idx_events_coordinates;
CREATE INDEX idx_events_coordinates ON public.events(latitude, longitude)
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_campaigns_status_created_at ON public.campaigns(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_campaign_templates_campaign_active ON public.campaign_templates(campaign_id, is_active, version DESC);

COMMIT;
