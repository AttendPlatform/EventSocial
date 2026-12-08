-- Recovered baseline production schema (pre-2026-10-05) plus 20260922202204 campaign tracking update.

BEGIN;

-- 1. Enums

DO $$ BEGIN
  CREATE TYPE public.campaign_status AS ENUM (
      'draft',
      'published',
      'paused',
      'archived'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.event_status AS ENUM (
      'draft',
      'published',
      'paused',
      'rejected',
      'archived'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.report_status AS ENUM (
      'pending',
      'reviewed',
      'resolved',
      'dismissed'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Tables

CREATE TABLE IF NOT EXISTS public.notification_preferences (
    user_id uuid NOT NULL,
    event_reminders boolean DEFAULT true NOT NULL,
    new_events boolean DEFAULT true NOT NULL,
    trending_events boolean DEFAULT true NOT NULL,
    campaign_activity boolean DEFAULT true NOT NULL,
    campaign_milestones boolean DEFAULT true NOT NULL,
    recommendations boolean DEFAULT true NOT NULL,
    campaign_insights boolean DEFAULT true NOT NULL,
    push_enabled boolean DEFAULT false NOT NULL,
    email_enabled boolean DEFAULT false NOT NULL,
    smart_notifications boolean DEFAULT true NOT NULL,
    quiet_hours_enabled boolean DEFAULT false NOT NULL,
    quiet_hours_start time without time zone,
    quiet_hours_end time without time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.analytics_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid,
    campaign_id uuid,
    user_id uuid,
    session_id text,
    event_type text NOT NULL,
    device text,
    country text,
    city text,
    referrer text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.campaign_analytics (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campaign_id uuid NOT NULL,
    visitor_id text NOT NULL,
    event_type text NOT NULL,
    share_platform text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    source text DEFAULT 'direct'::text NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb,
    CONSTRAINT campaign_analytics_event_type_check CHECK ((event_type = ANY (ARRAY['view'::text, 'generate'::text, 'download'::text, 'share'::text]))),
    CONSTRAINT campaign_analytics_source_check CHECK ((source = ANY (ARRAY['discover'::text, 'whatsapp'::text, 'facebook'::text, 'x'::text, 'instagram'::text, 'telegram'::text, 'email'::text, 'direct'::text, 'other'::text])))
);

CREATE TABLE IF NOT EXISTS public.campaign_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campaign_id uuid NOT NULL,
    name text DEFAULT 'Default Template'::text NOT NULL,
    asset_url text NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL,
    canvas_config jsonb DEFAULT '{}'::jsonb NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT template_dimensions_positive CHECK (((width > 0) AND (height > 0)))
);

CREATE TABLE IF NOT EXISTS public.campaigns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    creator_id uuid NOT NULL,
    title text NOT NULL,
    slug text NOT NULL,
    description text,
    status public.campaign_status DEFAULT 'draft'::public.campaign_status NOT NULL,
    views integer DEFAULT 0 NOT NULL,
    generations integer DEFAULT 0 NOT NULL,
    downloads integer DEFAULT 0 NOT NULL,
    shares integer DEFAULT 0 NOT NULL,
    participants integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    description text,
    icon text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.event_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    description text,
    icon text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.event_participants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    user_id uuid,
    name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT event_participants_name_check CHECK (((user_id IS NOT NULL) OR ((name IS NOT NULL) AND (length(TRIM(BOTH FROM name)) > 0))))
);

CREATE TABLE IF NOT EXISTS public.events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    creator_id uuid NOT NULL,
    category_id uuid,
    title text NOT NULL,
    slug text NOT NULL,
    description text,
    cover_image text,
    venue_name text,
    address text,
    city text,
    state text,
    country text DEFAULT 'Nigeria'::text,
    latitude double precision,
    longitude double precision,
    is_online boolean DEFAULT false NOT NULL,
    online_url text,
    start_at timestamp with time zone NOT NULL,
    end_at timestamp with time zone,
    status public.event_status DEFAULT 'draft'::public.event_status NOT NULL,
    views integer DEFAULT 0 NOT NULL,
    participant_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT events_end_after_start CHECK (((end_at IS NULL) OR (end_at >= start_at)))
);

CREATE TABLE IF NOT EXISTS public.notification_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    event_type text NOT NULL,
    event_id uuid,
    campaign_id uuid,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    dedupe_key text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.notification_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    type text NOT NULL,
    category text DEFAULT 'general'::text NOT NULL,
    title_template text NOT NULL,
    message_template text NOT NULL,
    action_label text,
    is_smart boolean DEFAULT true NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    message text,
    type text,
    link text,
    is_read boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'sent'::text,
    category text DEFAULT 'general'::text,
    action_url text,
    action_label text,
    event_id uuid,
    campaign_id uuid,
    metadata jsonb DEFAULT '{}'::jsonb,
    delivery_channel text DEFAULT 'in_app'::text,
    scheduled_for timestamp with time zone,
    sent_at timestamp with time zone,
    read_at timestamp with time zone,
    expires_at timestamp with time zone,
    dedupe_key text,
    priority text DEFAULT 'normal'::text NOT NULL,
    CONSTRAINT notifications_delivery_channel_check CHECK ((delivery_channel = ANY (ARRAY['in_app'::text, 'push'::text, 'email'::text, 'whatsapp'::text]))),
    CONSTRAINT notifications_priority_check CHECK ((priority = ANY (ARRAY['low'::text, 'normal'::text, 'high'::text, 'urgent'::text]))),
    CONSTRAINT notifications_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'sent'::text, 'read'::text, 'dismissed'::text, 'expired'::text])))
);

CREATE TABLE IF NOT EXISTS public.profiles (
    id uuid NOT NULL,
    username text,
    display_name text,
    bio text,
    avatar_url text,
    website text,
    city text,
    state text,
    country text DEFAULT 'Nigeria'::text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    cover_url text,
    location text,
    twitter text,
    full_name text,
    name text
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    endpoint text NOT NULL,
    p256dh text,
    auth text,
    user_agent text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reporter_id uuid,
    event_id uuid,
    campaign_id uuid,
    reason text NOT NULL,
    description text,
    status public.report_status DEFAULT 'pending'::public.report_status NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.saved_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    event_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

-- 3. Primary Keys and Unique Constraints

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'analytics_events_pkey') THEN
    ALTER TABLE ONLY public.analytics_events
        ADD CONSTRAINT analytics_events_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'campaign_analytics_pkey') THEN
    ALTER TABLE ONLY public.campaign_analytics
        ADD CONSTRAINT campaign_analytics_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'campaign_templates_pkey') THEN
    ALTER TABLE ONLY public.campaign_templates
        ADD CONSTRAINT campaign_templates_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'campaigns_pkey') THEN
    ALTER TABLE ONLY public.campaigns
        ADD CONSTRAINT campaigns_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'campaigns_slug_key') THEN
    ALTER TABLE ONLY public.campaigns
        ADD CONSTRAINT campaigns_slug_key UNIQUE (slug);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'categories_name_key') THEN
    ALTER TABLE ONLY public.categories
        ADD CONSTRAINT categories_name_key UNIQUE (name);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'categories_pkey') THEN
    ALTER TABLE ONLY public.categories
        ADD CONSTRAINT categories_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'categories_slug_key') THEN
    ALTER TABLE ONLY public.categories
        ADD CONSTRAINT categories_slug_key UNIQUE (slug);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_categories_name_key') THEN
    ALTER TABLE ONLY public.event_categories
        ADD CONSTRAINT event_categories_name_key UNIQUE (name);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_categories_pkey') THEN
    ALTER TABLE ONLY public.event_categories
        ADD CONSTRAINT event_categories_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_categories_slug_key') THEN
    ALTER TABLE ONLY public.event_categories
        ADD CONSTRAINT event_categories_slug_key UNIQUE (slug);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_participants_pkey') THEN
    ALTER TABLE ONLY public.event_participants
        ADD CONSTRAINT event_participants_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_pkey') THEN
    ALTER TABLE ONLY public.events
        ADD CONSTRAINT events_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_slug_key') THEN
    ALTER TABLE ONLY public.events
        ADD CONSTRAINT events_slug_key UNIQUE (slug);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_events_pkey') THEN
    ALTER TABLE ONLY public.notification_events
        ADD CONSTRAINT notification_events_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_preferences_pkey') THEN
    ALTER TABLE ONLY public.notification_preferences
        ADD CONSTRAINT notification_preferences_pkey PRIMARY KEY (user_id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_templates_pkey') THEN
    ALTER TABLE ONLY public.notification_templates
        ADD CONSTRAINT notification_templates_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_templates_type_key') THEN
    ALTER TABLE ONLY public.notification_templates
        ADD CONSTRAINT notification_templates_type_key UNIQUE (type);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notifications_pkey') THEN
    ALTER TABLE ONLY public.notifications
        ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_pkey') THEN
    ALTER TABLE ONLY public.profiles
        ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_username_key') THEN
    ALTER TABLE ONLY public.profiles
        ADD CONSTRAINT profiles_username_key UNIQUE (username);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'push_subscriptions_pkey') THEN
    ALTER TABLE ONLY public.push_subscriptions
        ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'push_subscriptions_user_id_endpoint_key') THEN
    ALTER TABLE ONLY public.push_subscriptions
        ADD CONSTRAINT push_subscriptions_user_id_endpoint_key UNIQUE (user_id, endpoint);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_pkey') THEN
    ALTER TABLE ONLY public.reports
        ADD CONSTRAINT reports_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saved_events_pkey') THEN
    ALTER TABLE ONLY public.saved_events
        ADD CONSTRAINT saved_events_pkey PRIMARY KEY (id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saved_events_user_id_event_id_key') THEN
    ALTER TABLE ONLY public.saved_events
        ADD CONSTRAINT saved_events_user_id_event_id_key UNIQUE (user_id, event_id);
  END IF;
END $$;

-- 4. Foreign Key Constraints

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'analytics_events_campaign_id_fkey') THEN
    ALTER TABLE ONLY public.analytics_events
        ADD CONSTRAINT analytics_events_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'analytics_events_event_id_fkey') THEN
    ALTER TABLE ONLY public.analytics_events
        ADD CONSTRAINT analytics_events_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'analytics_events_user_id_fkey') THEN
    ALTER TABLE ONLY public.analytics_events
        ADD CONSTRAINT analytics_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'campaign_analytics_campaign_id_fkey') THEN
    ALTER TABLE ONLY public.campaign_analytics
        ADD CONSTRAINT campaign_analytics_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'campaign_templates_campaign_id_fkey') THEN
    ALTER TABLE ONLY public.campaign_templates
        ADD CONSTRAINT campaign_templates_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'campaigns_creator_id_fkey') THEN
    ALTER TABLE ONLY public.campaigns
        ADD CONSTRAINT campaigns_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'campaigns_event_id_fkey') THEN
    ALTER TABLE ONLY public.campaigns
        ADD CONSTRAINT campaigns_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_participants_event_id_fkey') THEN
    ALTER TABLE ONLY public.event_participants
        ADD CONSTRAINT event_participants_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_participants_user_id_fkey') THEN
    ALTER TABLE ONLY public.event_participants
        ADD CONSTRAINT event_participants_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_category_id_fkey') THEN
    ALTER TABLE ONLY public.events
        ADD CONSTRAINT events_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.event_categories(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_creator_id_fkey') THEN
    ALTER TABLE ONLY public.events
        ADD CONSTRAINT events_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_events_campaign_id_fkey') THEN
    ALTER TABLE ONLY public.notification_events
        ADD CONSTRAINT notification_events_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_events_event_id_fkey') THEN
    ALTER TABLE ONLY public.notification_events
        ADD CONSTRAINT notification_events_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_events_user_id_fkey') THEN
    ALTER TABLE ONLY public.notification_events
        ADD CONSTRAINT notification_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notification_preferences_user_id_fkey') THEN
    ALTER TABLE ONLY public.notification_preferences
        ADD CONSTRAINT notification_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notifications_user_id_fkey') THEN
    ALTER TABLE ONLY public.notifications
        ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_id_fkey') THEN
    ALTER TABLE ONLY public.profiles
        ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'push_subscriptions_user_id_fkey') THEN
    ALTER TABLE ONLY public.push_subscriptions
        ADD CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_campaign_id_fkey') THEN
    ALTER TABLE ONLY public.reports
        ADD CONSTRAINT reports_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_event_id_fkey') THEN
    ALTER TABLE ONLY public.reports
        ADD CONSTRAINT reports_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_reporter_id_fkey') THEN
    ALTER TABLE ONLY public.reports
        ADD CONSTRAINT reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_reviewed_by_fkey') THEN
    ALTER TABLE ONLY public.reports
        ADD CONSTRAINT reports_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saved_events_event_id_fkey') THEN
    ALTER TABLE ONLY public.saved_events
        ADD CONSTRAINT saved_events_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saved_events_user_id_fkey') THEN
    ALTER TABLE ONLY public.saved_events
        ADD CONSTRAINT saved_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;
END $$;

-- 5. Indexes

CREATE INDEX IF NOT EXISTS campaign_analytics_campaign_id_idx ON public.campaign_analytics USING btree (campaign_id);

CREATE INDEX IF NOT EXISTS campaign_analytics_created_at_idx ON public.campaign_analytics USING btree (created_at);

CREATE INDEX IF NOT EXISTS campaign_analytics_event_type_idx ON public.campaign_analytics USING btree (event_type);

CREATE INDEX IF NOT EXISTS campaign_analytics_source_idx ON public.campaign_analytics USING btree (source);

CREATE INDEX IF NOT EXISTS campaign_analytics_visitor_id_idx ON public.campaign_analytics USING btree (visitor_id);

CREATE INDEX IF NOT EXISTS idx_analytics_campaign ON public.analytics_events USING btree (campaign_id);

CREATE INDEX IF NOT EXISTS idx_analytics_created ON public.analytics_events USING btree (created_at);

CREATE INDEX IF NOT EXISTS idx_analytics_event ON public.analytics_events USING btree (event_id);

CREATE INDEX IF NOT EXISTS idx_analytics_type ON public.analytics_events USING btree (event_type);

CREATE INDEX IF NOT EXISTS idx_campaigns_creator ON public.campaigns USING btree (creator_id);

CREATE INDEX IF NOT EXISTS idx_campaigns_event ON public.campaigns USING btree (event_id);

CREATE INDEX IF NOT EXISTS idx_campaigns_status ON public.campaigns USING btree (status);

CREATE INDEX IF NOT EXISTS idx_event_participants_event ON public.event_participants USING btree (event_id);

CREATE INDEX IF NOT EXISTS idx_event_participants_user ON public.event_participants USING btree (user_id);

CREATE INDEX IF NOT EXISTS idx_events_category ON public.events USING btree (category_id);

CREATE INDEX IF NOT EXISTS idx_events_coordinates ON public.events USING btree (latitude, longitude);

CREATE INDEX IF NOT EXISTS idx_events_creator ON public.events USING btree (creator_id);

CREATE INDEX IF NOT EXISTS idx_events_location ON public.events USING btree (country, state, city);

CREATE INDEX IF NOT EXISTS idx_events_start_at ON public.events USING btree (start_at);

CREATE INDEX IF NOT EXISTS idx_events_status ON public.events USING btree (status);

CREATE INDEX IF NOT EXISTS idx_notification_events_campaign_created ON public.notification_events USING btree (campaign_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notification_events_type_created ON public.notification_events USING btree (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notification_events_user_created ON public.notification_events USING btree (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_campaign ON public.notifications USING btree (campaign_id);

CREATE INDEX IF NOT EXISTS idx_notifications_unread ON public.notifications USING btree (user_id, is_read);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications USING btree (user_id);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications USING btree (user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_user_dedupe ON public.notifications USING btree (user_id, dedupe_key) WHERE (dedupe_key IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications USING btree (user_id, is_read);

CREATE INDEX IF NOT EXISTS idx_saved_events_event ON public.saved_events USING btree (event_id);

CREATE INDEX IF NOT EXISTS idx_saved_events_user ON public.saved_events USING btree (user_id);

CREATE INDEX IF NOT EXISTS idx_templates_campaign ON public.campaign_templates USING btree (campaign_id);

CREATE INDEX IF NOT EXISTS notification_events_campaign_idx ON public.notification_events USING btree (campaign_id, created_at DESC);

CREATE INDEX IF NOT EXISTS notification_events_campaign_type_idx ON public.notification_events USING btree (campaign_id, event_type);

CREATE UNIQUE INDEX IF NOT EXISTS notification_events_dedupe_idx ON public.notification_events USING btree (dedupe_key) WHERE (dedupe_key IS NOT NULL);

CREATE INDEX IF NOT EXISTS notification_events_type_created_idx ON public.notification_events USING btree (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS notification_events_type_idx ON public.notification_events USING btree (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS notification_events_user_idx ON public.notification_events USING btree (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS notification_preferences_user_idx ON public.notification_preferences USING btree (user_id);

CREATE INDEX IF NOT EXISTS notification_templates_active_idx ON public.notification_templates USING btree (is_active);

CREATE INDEX IF NOT EXISTS notifications_campaign_id_idx ON public.notifications USING btree (campaign_id);

CREATE INDEX IF NOT EXISTS notifications_created_at_idx ON public.notifications USING btree (created_at DESC);

CREATE INDEX IF NOT EXISTS notifications_event_id_idx ON public.notifications USING btree (event_id);

CREATE INDEX IF NOT EXISTS notifications_scheduled_for_idx ON public.notifications USING btree (scheduled_for);

CREATE INDEX IF NOT EXISTS notifications_user_category_created_idx ON public.notifications USING btree (user_id, category, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS notifications_user_dedupe_idx ON public.notifications USING btree (user_id, dedupe_key) WHERE (dedupe_key IS NOT NULL);

CREATE INDEX IF NOT EXISTS notifications_user_status_idx ON public.notifications USING btree (user_id, status);

CREATE INDEX IF NOT EXISTS notifications_user_unread_idx ON public.notifications USING btree (user_id, status, created_at DESC) WHERE (status = 'sent'::text);

CREATE INDEX IF NOT EXISTS push_subscriptions_active_idx ON public.push_subscriptions USING btree (user_id, is_active);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON public.push_subscriptions USING btree (user_id);

-- 6. Functions

CREATE OR REPLACE FUNCTION public.create_default_notification_preferences() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN

  INSERT INTO public.notification_preferences (
    user_id
  )
  VALUES (
    NEW.id
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;

END;
$$;

CREATE OR REPLACE FUNCTION public.create_my_notification(p_type text, p_category text, p_title text, p_message text, p_action_url text DEFAULT NULL::text, p_action_label text DEFAULT NULL::text, p_event_id uuid DEFAULT NULL::uuid, p_campaign_id uuid DEFAULT NULL::uuid, p_metadata jsonb DEFAULT '{}'::jsonb, p_delivery_channel text DEFAULT 'in_app'::text, p_dedupe_key text DEFAULT NULL::text, p_priority text DEFAULT 'normal'::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_user_id uuid;
  v_id uuid;
  v_allowed boolean := true;
  v_preferences public.notification_preferences%ROWTYPE;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Load preferences
  SELECT *
  INTO v_preferences
  FROM public.notification_preferences
  WHERE user_id = v_user_id;

  -- If no preferences exist, create defaults
  IF NOT FOUND THEN
    INSERT INTO public.notification_preferences (user_id)
    VALUES (v_user_id)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT *
    INTO v_preferences
    FROM public.notification_preferences
    WHERE user_id = v_user_id;
  END IF;

  -- Smart notification master switch
  IF COALESCE(v_preferences.smart_notifications, true) = false THEN
    v_allowed := false;
  END IF;

  -- Category-specific preferences
  IF p_category = 'events' THEN
    IF p_type = 'event_reminder'
       AND COALESCE(v_preferences.event_reminders, true) = false THEN
      v_allowed := false;
    END IF;

    IF p_type = 'new_event'
       AND COALESCE(v_preferences.new_events, true) = false THEN
      v_allowed := false;
    END IF;

    IF p_type = 'trending_event'
       AND COALESCE(v_preferences.trending_events, true) = false THEN
      v_allowed := false;
    END IF;
  END IF;

  IF p_category = 'campaigns' THEN
    IF p_type = 'campaign_milestone'
       AND COALESCE(v_preferences.campaign_milestones, true) = false THEN
      v_allowed := false;
    END IF;

    IF p_type IN (
      'campaign_generation',
      'campaign_traffic_spike',
      'campaign_source_insight',
      'campaign_dropoff'
    )
    AND COALESCE(v_preferences.campaign_activity, true) = false THEN
      v_allowed := false;
    END IF;
  END IF;

  IF p_category = 'recommendations'
     AND COALESCE(v_preferences.recommendations, true) = false THEN
    v_allowed := false;
  END IF;

  -- Stop if notification isn't allowed
  IF v_allowed = false THEN
    RETURN NULL;
  END IF;

  -- Deduplication
  IF p_dedupe_key IS NOT NULL THEN
    SELECT id
    INTO v_id
    FROM public.notifications
    WHERE user_id = v_user_id
      AND dedupe_key = p_dedupe_key
    LIMIT 1;

    IF v_id IS NOT NULL THEN
      RETURN v_id;
    END IF;
  END IF;

  INSERT INTO public.notifications (
    user_id,
    type,
    category,
    title,
    message,
    action_url,
    action_label,
    event_id,
    campaign_id,
    metadata,
    status,
    delivery_channel,
    sent_at,
    dedupe_key,
    priority
  )
  VALUES (
    v_user_id,
    p_type,
    p_category,
    p_title,
    p_message,
    p_action_url,
    p_action_label,
    p_event_id,
    p_campaign_id,
    COALESCE(p_metadata, '{}'::jsonb),
    'sent',
    p_delivery_channel,
    now(),
    p_dedupe_key,
    p_priority
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_notification_for_user(p_user_id uuid, p_type text, p_category text, p_title text, p_message text, p_action_url text DEFAULT NULL::text, p_action_label text DEFAULT NULL::text, p_event_id uuid DEFAULT NULL::uuid, p_campaign_id uuid DEFAULT NULL::uuid, p_metadata jsonb DEFAULT '{}'::jsonb, p_dedupe_key text DEFAULT NULL::text, p_priority text DEFAULT 'normal'::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_notification_id uuid;
  v_enabled boolean := true;
begin

  -- No target = nothing to create.
  if p_user_id is null then
    return null;
  end if;


  -- =======================================================
  -- CHECK USER PREFERENCES
  -- =======================================================

  select
    case
      when p_category = 'campaign'
        then campaign_activity

      when p_category = 'reminder'
        then event_reminders

      when p_category = 'recommendation'
        then recommendations

      when p_category = 'event'
        then new_events

      else true
    end

  into v_enabled

  from public.notification_preferences

  where user_id = p_user_id;


  -- If the user has disabled this category,
  -- do not create the notification.
  if coalesce(v_enabled, true) = false then
    return null;
  end if;


  -- =======================================================
  -- INSERT NOTIFICATION
  -- =======================================================

  insert into public.notifications (
    user_id,
    title,
    message,
    type,
    link,
    is_read,
    status,
    category,
    action_url,
    action_label,
    event_id,
    campaign_id,
    metadata,
    delivery_channel,
    dedupe_key,
    priority
  )

  values (
    p_user_id,
    p_title,
    p_message,
    p_type,

    -- Keep the existing legacy link column populated too.
    p_action_url,

    false,

    'sent',

    p_category,

    p_action_url,
    p_action_label,

    p_event_id,
    p_campaign_id,

    coalesce(
      p_metadata,
      '{}'::jsonb
    ),

    'in_app',

    p_dedupe_key,

    case
      when p_priority in (
        'low',
        'normal',
        'high',
        'urgent'
      )
      then p_priority
      else 'normal'
    end
  )

  on conflict (
    user_id,
    dedupe_key
  )
  where dedupe_key is not null

  do nothing

  returning id
  into v_notification_id;


  return v_notification_id;

end;
$$;

CREATE OR REPLACE FUNCTION public.expire_old_notifications() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.notifications
  SET status = 'expired'
  WHERE status IN ('sent', 'scheduled')
    AND expires_at IS NOT NULL
    AND expires_at <= now();

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_campaign_analytics(campaign_uuid uuid) RETURNS TABLE(total_views bigint, total_generations bigint, total_downloads bigint, total_shares bigint, unique_participants bigint, discover_count bigint, whatsapp_count bigint, facebook_count bigint, x_count bigint, instagram_count bigint, telegram_count bigint, email_count bigint, direct_count bigint, other_count bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin

  -- Verify campaign ownership
  if not exists (
    select 1
    from public.campaigns c
    where c.id = campaign_uuid
      and c.creator_id = auth.uid()
  ) then
    raise exception 'Not authorized';
  end if;

  return query
  select
    count(*) filter (
      where ca.event_type = 'view'
    )::bigint,

    count(*) filter (
      where ca.event_type = 'generate'
    )::bigint,

    count(*) filter (
      where ca.event_type = 'download'
    )::bigint,

    count(*) filter (
      where ca.event_type = 'share'
    )::bigint,

    count(distinct ca.visitor_id) filter (
      where ca.event_type = 'generate'
    )::bigint,

    count(*) filter (
      where ca.event_type = 'view'
        and ca.source = 'discover'
    )::bigint,

    count(*) filter (
      where ca.event_type = 'view'
        and ca.source = 'whatsapp'
    )::bigint,

    count(*) filter (
      where ca.event_type = 'view'
        and ca.source = 'facebook'
    )::bigint,

    count(*) filter (
      where ca.event_type = 'view'
        and ca.source = 'x'
    )::bigint,

    count(*) filter (
      where ca.event_type = 'view'
        and ca.source = 'instagram'
    )::bigint,

    count(*) filter (
      where ca.event_type = 'view'
        and ca.source = 'telegram'
    )::bigint,

    count(*) filter (
      where ca.event_type = 'view'
        and ca.source = 'email'
    )::bigint,

    count(*) filter (
      where ca.event_type = 'view'
        and ca.source = 'direct'
    )::bigint,

    count(*) filter (
      where ca.event_type = 'view'
        and ca.source = 'other'
    )::bigint

  from public.campaign_analytics ca
  where ca.campaign_id = campaign_uuid;

end;
$$;

CREATE OR REPLACE FUNCTION public.get_campaign_recent_activity(campaign_uuid uuid, activity_limit integer DEFAULT 20) RETURNS TABLE(activity_id uuid, event_type text, source text, share_platform text, created_at timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin

  -- Verify campaign ownership
  if not exists (
    select 1
    from public.campaigns c
    where c.id = campaign_uuid
      and c.creator_id = auth.uid()
  ) then
    raise exception 'Not authorized';
  end if;

  return query
  select
    ca.id as activity_id,
    ca.event_type,
    ca.source,
    ca.share_platform,
    ca.created_at

  from public.campaign_analytics ca

  where ca.campaign_id = campaign_uuid

  order by ca.created_at desc

  limit least(
    greatest(activity_limit, 1),
    100
  );

end;
$$;
SET default_tablespace = '';
SET default_table_access_method = heap;

CREATE OR REPLACE FUNCTION public.get_my_notification_preferences() RETURNS public.notification_preferences
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$

  select *
  from public.notification_preferences
  where user_id = auth.uid();

$$;

CREATE OR REPLACE FUNCTION public.get_my_notifications(p_limit integer DEFAULT 30, p_category text DEFAULT NULL::text) RETURNS TABLE(id uuid, type text, category text, title text, message text, action_url text, action_label text, event_id uuid, campaign_id uuid, metadata jsonb, delivery_channel text, status text, priority text, read_at timestamp with time zone, created_at timestamp with time zone)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$

  select
    n.id,
    n.type,
    n.category,
    n.title,
    n.message,

    coalesce(
      n.action_url,
      n.link
    ) as action_url,

    n.action_label,

    n.event_id,
    n.campaign_id,

    coalesce(
      n.metadata,
      '{}'::jsonb
    ) as metadata,

    coalesce(
      n.delivery_channel,
      'in_app'
    ) as delivery_channel,

    case
      when n.is_read = true
        then 'read'
      else 'unread'
    end as status,

    n.priority,

    n.read_at,

    n.created_at

  from public.notifications n

  where n.user_id = auth.uid()

    and (
      p_category is null
      or n.category = p_category
    )

    and (
      n.expires_at is null
      or n.expires_at > now()
    )

  order by
    n.created_at desc

  limit greatest(
    1,
    least(
      coalesce(p_limit, 30),
      100
    )
  );

$$;

CREATE OR REPLACE FUNCTION public.get_unread_notification_count() RETURNS bigint
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$

  select count(*)

  from public.notifications

  where user_id = auth.uid()

    and is_read = false

    and (
      expires_at is null
      or expires_at > now()
    );

$$;

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  insert into public.profiles (
    id,
    display_name,
    avatar_url
  )
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(new.email, '@', 1)
    ),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

CREATE OR REPLACE FUNCTION public.increment_campaign_download(campaign_uuid uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update public.campaigns
  set downloads = coalesce(downloads, 0) + 1
  where id = campaign_uuid
    and status = 'published';
$$;

CREATE OR REPLACE FUNCTION public.increment_campaign_generation(campaign_uuid uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update public.campaigns
  set
    generations = coalesce(generations, 0) + 1,
    participants = coalesce(participants, 0) + 1
  where id = campaign_uuid
    and status = 'published';
$$;

CREATE OR REPLACE FUNCTION public.increment_campaign_metric(campaign_id uuid, metric_name text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    AS $$
BEGIN
  IF metric_name = 'views' THEN
    UPDATE campaigns SET views = COALESCE(views, 0) + 1 WHERE id = campaign_id;
  ELSIF metric_name = 'generations' THEN
    UPDATE campaigns SET generations = COALESCE(generations, 0) + 1, participants = COALESCE(participants, 0) + 1 WHERE id = campaign_id;
  ELSIF metric_name = 'downloads' THEN
    UPDATE campaigns SET downloads = COALESCE(downloads, 0) + 1 WHERE id = campaign_id;
  ELSIF metric_name = 'shares' THEN
    UPDATE campaigns SET shares = COALESCE(shares, 0) + 1 WHERE id = campaign_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_campaign_views(campaign_uuid uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update public.campaigns
  set views = coalesce(views, 0) + 1
  where id = campaign_uuid
    and status = 'published';
$$;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_count integer;
begin

  update public.notifications

  set
    is_read = true,
    status = 'read',
    read_at = coalesce(
      read_at,
      now()
    )

  where user_id = auth.uid()
    and is_read = false;


  get diagnostics
    v_count = row_count;


  return v_count;

end;
$$;

CREATE OR REPLACE FUNCTION public.mark_notification_read(p_notification_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin

  update public.notifications

  set
    is_read = true,
    status = 'read',
    read_at = coalesce(
      read_at,
      now()
    )

  where id = p_notification_id
    and user_id = auth.uid()
    and is_read = false;


  return found;

end;
$$;

CREATE OR REPLACE FUNCTION public.process_smart_notification(p_user_id uuid, p_type text, p_category text, p_title text, p_message text, p_action_url text DEFAULT NULL::text, p_action_label text DEFAULT NULL::text, p_event_id uuid DEFAULT NULL::uuid, p_campaign_id uuid DEFAULT NULL::uuid, p_metadata jsonb DEFAULT '{}'::jsonb, p_dedupe_key text DEFAULT NULL::text, p_priority text DEFAULT 'normal'::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_preferences public.notification_preferences%rowtype;
  v_notification_id uuid;
  v_existing_id uuid;
  v_now time;
  v_quiet_start time;
  v_quiet_end time;
  v_in_quiet_hours boolean := false;
begin

  /*
   * ---------------------------------------------------------
   * 1. Validate recipient
   * ---------------------------------------------------------
   */

  if p_user_id is null then
    return null;
  end if;


  /*
   * ---------------------------------------------------------
   * 2. Load notification preferences
   * ---------------------------------------------------------
   */

  select *
  into v_preferences
  from public.notification_preferences
  where user_id = p_user_id
  limit 1;


  /*
   * If the user has no preferences yet,
   * create the defaults.
   */

  if not found then

    insert into public.notification_preferences (
      user_id
    )
    values (
      p_user_id
    )
    on conflict (user_id) do nothing;

    select *
    into v_preferences
    from public.notification_preferences
    where user_id = p_user_id
    limit 1;

  end if;


  /*
   * ---------------------------------------------------------
   * 3. Check category preferences
   * ---------------------------------------------------------
   */

  if p_category in ('event', 'events') then

    if p_type in (
      'event_reminder',
      'event_starting_soon'
    )
    and not v_preferences.event_reminders then
      return null;
    end if;

    if p_type = 'new_event'
    and not v_preferences.new_events then
      return null;
    end if;

    if p_type = 'trending_event'
    and not v_preferences.trending_events then
      return null;
    end if;

    if p_type = 'event_recommendation'
    and not v_preferences.recommendations then
      return null;
    end if;

  end if;


  /*
   * Campaign notifications
   */

  if p_category in ('campaign', 'campaigns') then

    if p_type in (
      'campaign_generation',
      'campaign_download',
      'campaign_share'
    )
    and not v_preferences.campaign_activity then
      return null;
    end if;

    if p_type = 'campaign_milestone'
    and not v_preferences.campaign_milestones then
      return null;
    end if;

    if p_type = 'campaign_insight'
    and not v_preferences.campaign_insights then
      return null;
    end if;

  end if;


  /*
   * ---------------------------------------------------------
   * 4. Smart notifications
   * ---------------------------------------------------------
   *
   * System notifications are still allowed even when
   * smart notifications are disabled.
   */

  if not v_preferences.smart_notifications
     and p_type not in (
       'system_update',
       'security',
       'account'
     )
  then
    return null;
  end if;


  /*
   * ---------------------------------------------------------
   * 5. Deduplication
   * ---------------------------------------------------------
   */

  if p_dedupe_key is not null then

    select id
    into v_existing_id
    from public.notifications
    where user_id = p_user_id
      and dedupe_key = p_dedupe_key
    limit 1;

    if v_existing_id is not null then
      return v_existing_id;
    end if;

  end if;


  /*
   * ---------------------------------------------------------
   * 6. Quiet hours
   * ---------------------------------------------------------
   */

  if v_preferences.quiet_hours_enabled then

    v_now := localtime;

    v_quiet_start := v_preferences.quiet_hours_start;
    v_quiet_end := v_preferences.quiet_hours_end;

    if v_quiet_start is not null
       and v_quiet_end is not null
    then

      /*
       * Normal quiet period:
       * 22:00 → 23:00
       */

      if v_quiet_start < v_quiet_end then

        if v_now >= v_quiet_start
           and v_now < v_quiet_end
        then
          v_in_quiet_hours := true;
        end if;

      /*
       * Overnight quiet period:
       * 22:00 → 07:00
       */

      else

        if v_now >= v_quiet_start
           or v_now < v_quiet_end
        then
          v_in_quiet_hours := true;
        end if;

      end if;

    end if;

  end if;


  /*
   * ---------------------------------------------------------
   * 7. Quiet hours behaviour
   * ---------------------------------------------------------
   *
   * Urgent notifications can still be delivered.
   *
   * Other notifications are scheduled for the end of
   * quiet hours.
   */

  if v_in_quiet_hours
     and lower(coalesce(p_priority, 'normal')) <> 'urgent'
  then

    insert into public.notifications (
      user_id,
      title,
      message,
      type,
      link,
      is_read,
      status,
      category,
      action_url,
      action_label,
      event_id,
      campaign_id,
      metadata,
      delivery_channel,
      scheduled_for,
      dedupe_key,
      priority
    )
    values (
      p_user_id,
      p_title,
      p_message,
      p_type,
      p_action_url,
      false,
      'scheduled',
      p_category,
      p_action_url,
      p_action_label,
      p_event_id,
      p_campaign_id,
      coalesce(p_metadata, '{}'::jsonb),
      'in_app',
      (
        current_date
        + v_quiet_end
      )::timestamptz,
      p_dedupe_key,
      coalesce(p_priority, 'normal')
    )
    returning id into v_notification_id;

    return v_notification_id;

  end if;


  /*
   * ---------------------------------------------------------
   * 8. Create immediate notification
   * ---------------------------------------------------------
   */

  insert into public.notifications (
    user_id,
    title,
    message,
    type,
    link,
    is_read,
    status,
    category,
    action_url,
    action_label,
    event_id,
    campaign_id,
    metadata,
    delivery_channel,
    sent_at,
    dedupe_key,
    priority
  )
  values (
    p_user_id,
    p_title,
    p_message,
    p_type,
    p_action_url,
    false,
    'sent',
    p_category,
    p_action_url,
    p_action_label,
    p_event_id,
    p_campaign_id,
    coalesce(p_metadata, '{}'::jsonb),
    'in_app',
    now(),
    p_dedupe_key,
    coalesce(p_priority, 'normal')
  )
  returning id into v_notification_id;


  return v_notification_id;

end;
$$;

CREATE OR REPLACE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_notification_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.track_campaign_event(p_campaign_id uuid, p_event_type text, p_visitor_id text DEFAULT NULL::text, p_metadata jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_campaign public.campaigns%ROWTYPE;
  v_notification_id uuid;
  v_dedupe_key text;
BEGIN

  -- ----------------------------------------------------------
  -- 1. Get campaign
  -- ----------------------------------------------------------
  SELECT *
  INTO v_campaign
  FROM public.campaigns
  WHERE id = p_campaign_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Campaign not found';
  END IF;


  -- ----------------------------------------------------------
  -- 2. Record the event
  -- ----------------------------------------------------------
  INSERT INTO public.notification_events (
    user_id,
    event_type,
    event_id,
    campaign_id,
    metadata,
    dedupe_key
  )
  VALUES (
    v_campaign.creator_id,
    p_event_type,
    v_campaign.event_id,
    p_campaign_id,
    COALESCE(p_metadata, '{}'::jsonb),
    CASE
      WHEN p_visitor_id IS NOT NULL
      THEN p_event_type || ':' || p_campaign_id::text || ':' || p_visitor_id
      ELSE NULL
    END
  );


  -- ----------------------------------------------------------
  -- 3. Update campaign counters
  -- ----------------------------------------------------------
  CASE p_event_type

    WHEN 'view' THEN
      UPDATE public.campaigns
      SET views = COALESCE(views, 0) + 1,
          updated_at = now()
      WHERE id = p_campaign_id;


    WHEN 'generation' THEN
      UPDATE public.campaigns
      SET generations = COALESCE(generations, 0) + 1,
          participants = GREATEST(
            COALESCE(participants, 0),
            COALESCE(generations, 0) + 1
          ),
          updated_at = now()
      WHERE id = p_campaign_id;


    WHEN 'download' THEN
      UPDATE public.campaigns
      SET downloads = COALESCE(downloads, 0) + 1,
          updated_at = now()
      WHERE id = p_campaign_id;


    WHEN 'share' THEN
      UPDATE public.campaigns
      SET shares = COALESCE(shares, 0) + 1,
          updated_at = now()
      WHERE id = p_campaign_id;


    ELSE
      NULL;

  END CASE;


  -- ----------------------------------------------------------
  -- 4. Smart notification deduplication
  -- ----------------------------------------------------------
  v_dedupe_key :=
    'campaign_' ||
    p_event_type ||
    '_' ||
    p_campaign_id::text ||
    '_' ||
    COALESCE(
      to_char(now(), 'YYYY-MM-DD-HH24'),
      ''
    );


  -- ----------------------------------------------------------
  -- 5. Notify campaign creator
  -- ----------------------------------------------------------
  IF p_event_type = 'generation' THEN

    SELECT public.create_notification_for_user(
      v_campaign.creator_id,
      'campaign_activity',
      'campaigns',
      'New DP generated',
      'Someone just generated a personalized DP from your campaign.',
      '/events/' || v_campaign.event_id::text || '/campaigns',
      'View campaign',
      v_campaign.event_id,
      v_campaign.id,
      jsonb_build_object(
        'campaign_id', v_campaign.id,
        'campaign_title', v_campaign.title,
        'visitor_id', p_visitor_id
      ),
      v_dedupe_key,
      'normal'
    )
    INTO v_notification_id;


  ELSIF p_event_type = 'download' THEN

    SELECT public.create_notification_for_user(
      v_campaign.creator_id,
      'campaign_activity',
      'campaigns',
      'Your campaign got a download',
      'Someone downloaded a generated DP from your campaign.',
      '/events/' || v_campaign.event_id::text || '/campaigns',
      'View campaign',
      v_campaign.event_id,
      v_campaign.id,
      jsonb_build_object(
        'campaign_id', v_campaign.id,
        'campaign_title', v_campaign.title,
        'visitor_id', p_visitor_id
      ),
      v_dedupe_key,
      'normal'
    )
    INTO v_notification_id;


  ELSIF p_event_type = 'share' THEN

    SELECT public.create_notification_for_user(
      v_campaign.creator_id,
      'campaign_activity',
      'campaigns',
      'Your campaign was shared',
      'Someone shared a generated DP from your campaign.',
      '/events/' || v_campaign.event_id::text || '/campaigns',
      'View campaign',
      v_campaign.event_id,
      v_campaign.id,
      jsonb_build_object(
        'campaign_id', v_campaign.id,
        'campaign_title', v_campaign.title,
        'visitor_id', p_visitor_id
      ),
      v_dedupe_key,
      'normal'
    )
    INTO v_notification_id;

  END IF;


  -- ----------------------------------------------------------
  -- 6. Return result
  -- ----------------------------------------------------------
  RETURN jsonb_build_object(
    'success', true,
    'campaign_id', p_campaign_id,
    'event_type', p_event_type,
    'notification_id', v_notification_id
  );

END;
$$;

CREATE OR REPLACE FUNCTION public.track_campaign_event(campaign_uuid uuid, visitor_uuid text, event_name text, traffic_source text DEFAULT 'direct'::text, share_network text DEFAULT NULL::text, event_metadata jsonb DEFAULT '{}'::jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  is_first_generation boolean := false;
  normalized_source text;
  v_campaign public.campaigns%rowtype;
  v_notification_id uuid;
  v_dedupe_key text;
begin
  /*
   * 1. Load only published campaigns.
   */
  select *
  into v_campaign
  from public.campaigns c
  where c.id = campaign_uuid
    and c.status = 'published';

  if not found then
    return;
  end if;

  /*
   * 2. Normalize traffic source.
   */
  normalized_source :=
    case
      when traffic_source in (
        'discover',
        'whatsapp',
        'facebook',
        'x',
        'instagram',
        'telegram',
        'email',
        'direct',
        'other'
      )
      then traffic_source
      else 'other'
    end;

  /*
   * 3. A visitor becomes a participant only on their first generation.
   */
  if event_name = 'generate' then
    if not exists (
      select 1
      from public.campaign_analytics ca
      where ca.campaign_id = campaign_uuid
        and ca.visitor_id = visitor_uuid
        and ca.event_type = 'generate'
    ) then
      is_first_generation := true;
    end if;
  end if;

  /*
   * 4. Record analytics event.
   */
  insert into public.campaign_analytics (
    campaign_id,
    visitor_id,
    event_type,
    source,
    share_platform,
    metadata
  )
  values (
    campaign_uuid,
    visitor_uuid,
    event_name,
    normalized_source,
    share_network,
    coalesce(event_metadata, '{}'::jsonb)
  );

  /*
   * 5. Update campaign counters.
   * This is now the single source of truth for these counters.
   */
  if event_name = 'view' then

    update public.campaigns
    set views = coalesce(views, 0) + 1,
        updated_at = now()
    where id = campaign_uuid;

  elsif event_name = 'generate' then

    update public.campaigns
    set generations = coalesce(generations, 0) + 1,
        participants = coalesce(participants, 0)
          + case when is_first_generation then 1 else 0 end,
        updated_at = now()
    where id = campaign_uuid;

  elsif event_name = 'download' then

    update public.campaigns
    set downloads = coalesce(downloads, 0) + 1,
        updated_at = now()
    where id = campaign_uuid;

  elsif event_name = 'share' then

    update public.campaigns
    set shares = coalesce(shares, 0) + 1,
        updated_at = now()
    where id = campaign_uuid;

  end if;

  /*
   * 6. Create creator notifications.
   * One notification per visitor/event/campaign/hour.
   */
  if event_name in ('generate', 'download', 'share')
     and v_campaign.creator_id is not null then

    v_dedupe_key :=
      'campaign:' ||
      event_name ||
      ':' ||
      campaign_uuid::text ||
      ':' ||
      coalesce(visitor_uuid, 'anonymous') ||
      ':' ||
      to_char(now(), 'YYYY-MM-DD-HH24');

    if event_name = 'generate' then

      select public.create_notification_for_user(
        v_campaign.creator_id,
        'campaign_activity',
        'campaign',
        'New DP generated',
        'Someone just generated a personalized DP from your campaign.',
        '/events/' || v_campaign.event_id::text || '/campaigns',
        'View campaign',
        v_campaign.event_id,
        v_campaign.id,
        jsonb_build_object(
          'campaign_id', v_campaign.id,
          'campaign_title', v_campaign.title,
          'visitor_id', visitor_uuid,
          'event_type', event_name
        ),
        v_dedupe_key,
        'normal'
      )
      into v_notification_id;

    elsif event_name = 'download' then

      select public.create_notification_for_user(
        v_campaign.creator_id,
        'campaign_activity',
        'campaign',
        'Your campaign got a download',
        'Someone downloaded a generated DP from your campaign.',
        '/events/' || v_campaign.event_id::text || '/campaigns',
        'View campaign',
        v_campaign.event_id,
        v_campaign.id,
        jsonb_build_object(
          'campaign_id', v_campaign.id,
          'campaign_title', v_campaign.title,
          'visitor_id', visitor_uuid,
          'event_type', event_name
        ),
        v_dedupe_key,
        'normal'
      )
      into v_notification_id;

    elsif event_name = 'share' then

      select public.create_notification_for_user(
        v_campaign.creator_id,
        'campaign_activity',
        'campaign',
        'Your campaign was shared',
        'Someone shared a generated DP from your campaign.',
        '/events/' || v_campaign.event_id::text || '/campaigns',
        'View campaign',
        v_campaign.event_id,
        v_campaign.id,
        jsonb_build_object(
          'campaign_id', v_campaign.id,
          'campaign_title', v_campaign.title,
          'visitor_id', visitor_uuid,
          'event_type', event_name
        ),
        v_dedupe_key,
        'normal'
      )
      into v_notification_id;

    end if;
  end if;

end;
$$;

CREATE OR REPLACE FUNCTION public.update_campaign_participant_count() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin

  if new.event_id is not null then

    update public.campaigns
    set participants = (
      select count(*)
      from public.event_participants ep
      where ep.event_id = new.event_id
    )
    where event_id = new.event_id;

  end if;

  return new;
end;
$$;

CREATE OR REPLACE FUNCTION public.update_event_participant_count() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin

  if tg_op = 'INSERT' then

    update public.events
    set participant_count = (
      select count(*)
      from public.event_participants
      where event_id = new.event_id
    )
    where id = new.event_id;

    return new;

  elsif tg_op = 'DELETE' then

    update public.events
    set participant_count = (
      select count(*)
      from public.event_participants
      where event_id = old.event_id
    )
    where id = old.event_id;

    return old;

  end if;

  return null;
end;
$$;

CREATE OR REPLACE FUNCTION public.update_notification_preferences(p_event_reminders boolean DEFAULT NULL::boolean, p_new_events boolean DEFAULT NULL::boolean, p_trending_events boolean DEFAULT NULL::boolean, p_campaign_activity boolean DEFAULT NULL::boolean, p_campaign_milestones boolean DEFAULT NULL::boolean, p_recommendations boolean DEFAULT NULL::boolean, p_campaign_insights boolean DEFAULT NULL::boolean, p_push_enabled boolean DEFAULT NULL::boolean, p_email_enabled boolean DEFAULT NULL::boolean, p_smart_notifications boolean DEFAULT NULL::boolean, p_quiet_hours_enabled boolean DEFAULT NULL::boolean, p_quiet_hours_start time without time zone DEFAULT NULL::time without time zone, p_quiet_hours_end time without time zone DEFAULT NULL::time without time zone) RETURNS public.notification_preferences
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_result public.notification_preferences;
begin

  insert into public.notification_preferences (
    user_id
  )

  values (
    auth.uid()
  )

  on conflict (user_id)
  do nothing;


  update public.notification_preferences

  set
    event_reminders =
      coalesce(
        p_event_reminders,
        event_reminders
      ),

    new_events =
      coalesce(
        p_new_events,
        new_events
      ),

    trending_events =
      coalesce(
        p_trending_events,
        trending_events
      ),

    campaign_activity =
      coalesce(
        p_campaign_activity,
        campaign_activity
      ),

    campaign_milestones =
      coalesce(
        p_campaign_milestones,
        campaign_milestones
      ),

    recommendations =
      coalesce(
        p_recommendations,
        recommendations
      ),

    campaign_insights =
      coalesce(
        p_campaign_insights,
        campaign_insights
      ),

    push_enabled =
      coalesce(
        p_push_enabled,
        push_enabled
      ),

    email_enabled =
      coalesce(
        p_email_enabled,
        email_enabled
      ),

    smart_notifications =
      coalesce(
        p_smart_notifications,
        smart_notifications
      ),

    quiet_hours_enabled =
      coalesce(
        p_quiet_hours_enabled,
        quiet_hours_enabled
      ),

    quiet_hours_start =
      coalesce(
        p_quiet_hours_start,
        quiet_hours_start
      ),

    quiet_hours_end =
      coalesce(
        p_quiet_hours_end,
        quiet_hours_end
      ),

    updated_at = now()

  where user_id = auth.uid()

  returning *
  into v_result;


  return v_result;

end;
$$;

CREATE OR REPLACE FUNCTION public.update_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 7. Table Triggers

DROP TRIGGER IF EXISTS campaign_participant_count_trigger ON public.event_participants;
CREATE TRIGGER campaign_participant_count_trigger AFTER INSERT OR DELETE ON public.event_participants FOR EACH ROW EXECUTE FUNCTION public.update_campaign_participant_count();

DROP TRIGGER IF EXISTS campaigns_updated_at ON public.campaigns;
CREATE TRIGGER campaigns_updated_at BEFORE UPDATE ON public.campaigns FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS event_participant_count_trigger ON public.event_participants;
CREATE TRIGGER event_participant_count_trigger AFTER INSERT OR DELETE ON public.event_participants FOR EACH ROW EXECUTE FUNCTION public.update_event_participant_count();

DROP TRIGGER IF EXISTS events_updated_at ON public.events;
CREATE TRIGGER events_updated_at BEFORE UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS notification_preferences_updated_at ON public.notification_preferences;
CREATE TRIGGER notification_preferences_updated_at BEFORE UPDATE ON public.notification_preferences FOR EACH ROW EXECUTE FUNCTION public.set_notification_updated_at();

DROP TRIGGER IF EXISTS notification_templates_updated_at ON public.notification_templates;
CREATE TRIGGER notification_templates_updated_at BEFORE UPDATE ON public.notification_templates FOR EACH ROW EXECUTE FUNCTION public.set_notification_updated_at();

DROP TRIGGER IF EXISTS profiles_updated_at ON public.profiles;
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS push_subscriptions_updated_at ON public.push_subscriptions;
CREATE TRIGGER push_subscriptions_updated_at BEFORE UPDATE ON public.push_subscriptions FOR EACH ROW EXECUTE FUNCTION public.set_notification_updated_at();

DROP TRIGGER IF EXISTS templates_updated_at ON public.campaign_templates;
CREATE TRIGGER templates_updated_at BEFORE UPDATE ON public.campaign_templates FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- 8. Auth User Triggers

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS on_auth_user_created_notification_preferences ON auth.users;
CREATE TRIGGER on_auth_user_created_notification_preferences
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.create_default_notification_preferences();

-- 9. Row Level Security

ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.campaign_analytics ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.campaign_templates ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.event_categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.event_participants ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notification_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.saved_events ENABLE ROW LEVEL SECURITY;
--
-- PostgreSQL database dump complete
--

-- 10. RLS Policies

DROP POLICY IF EXISTS "Anyone can join published events" ON public.event_participants;
CREATE POLICY "Anyone can join published events" ON public.event_participants FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = event_participants.event_id) AND (e.status = 'published'::public.event_status)))));

DROP POLICY IF EXISTS "Anyone can record analytics" ON public.analytics_events;
CREATE POLICY "Anyone can record analytics" ON public.analytics_events FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Anyone can record campaign analytics" ON public.campaign_analytics;
CREATE POLICY "Anyone can record campaign analytics" ON public.campaign_analytics FOR INSERT TO authenticated, anon WITH CHECK ((EXISTS ( SELECT 1
   FROM public.campaigns
  WHERE ((campaigns.id = campaign_analytics.campaign_id) AND (campaigns.status = 'published'::public.campaign_status)))));

DROP POLICY IF EXISTS "Anyone can submit reports" ON public.reports;
CREATE POLICY "Anyone can submit reports" ON public.reports FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Anyone can view active notification templates" ON public.notification_templates;
CREATE POLICY "Anyone can view active notification templates" ON public.notification_templates FOR SELECT TO authenticated, anon USING ((is_active = true));

DROP POLICY IF EXISTS "Anyone can view categories" ON public.categories;
CREATE POLICY "Anyone can view categories" ON public.categories FOR SELECT USING (true);

DROP POLICY IF EXISTS "Campaign creators can create templates" ON public.campaign_templates;
CREATE POLICY "Campaign creators can create templates" ON public.campaign_templates FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.campaigns c
  WHERE ((c.id = campaign_templates.campaign_id) AND (c.creator_id = auth.uid())))));

DROP POLICY IF EXISTS "Campaign creators can delete templates" ON public.campaign_templates;
CREATE POLICY "Campaign creators can delete templates" ON public.campaign_templates FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.campaigns c
  WHERE ((c.id = campaign_templates.campaign_id) AND (c.creator_id = auth.uid())))));

DROP POLICY IF EXISTS "Campaign creators can update templates" ON public.campaign_templates;
CREATE POLICY "Campaign creators can update templates" ON public.campaign_templates FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.campaigns c
  WHERE ((c.id = campaign_templates.campaign_id) AND (c.creator_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.campaigns c
  WHERE ((c.id = campaign_templates.campaign_id) AND (c.creator_id = auth.uid())))));

DROP POLICY IF EXISTS "Categories are publicly readable" ON public.event_categories;
CREATE POLICY "Categories are publicly readable" ON public.event_categories FOR SELECT USING (true);

DROP POLICY IF EXISTS "Creators can delete campaigns" ON public.campaigns;
CREATE POLICY "Creators can delete campaigns" ON public.campaigns FOR DELETE TO authenticated USING ((creator_id = auth.uid()));

DROP POLICY IF EXISTS "Creators can delete their events" ON public.events;
CREATE POLICY "Creators can delete their events" ON public.events FOR DELETE TO authenticated USING ((creator_id = auth.uid()));

DROP POLICY IF EXISTS "Creators can update campaigns" ON public.campaigns;
CREATE POLICY "Creators can update campaigns" ON public.campaigns FOR UPDATE TO authenticated USING ((creator_id = auth.uid())) WITH CHECK ((creator_id = auth.uid()));

DROP POLICY IF EXISTS "Creators can update their events" ON public.events;
CREATE POLICY "Creators can update their events" ON public.events FOR UPDATE TO authenticated USING ((creator_id = auth.uid())) WITH CHECK ((creator_id = auth.uid()));

DROP POLICY IF EXISTS "Creators can view their analytics" ON public.analytics_events;
CREATE POLICY "Creators can view their analytics" ON public.analytics_events FOR SELECT TO authenticated USING (((EXISTS ( SELECT 1
   FROM public.events e
  WHERE ((e.id = analytics_events.event_id) AND (e.creator_id = auth.uid())))) OR (EXISTS ( SELECT 1
   FROM public.campaigns c
  WHERE ((c.id = analytics_events.campaign_id) AND (c.creator_id = auth.uid()))))));

DROP POLICY IF EXISTS "Participants can be publicly viewed" ON public.event_participants;
CREATE POLICY "Participants can be publicly viewed" ON public.event_participants FOR SELECT USING (true);

DROP POLICY IF EXISTS "Profiles are publicly readable" ON public.profiles;
CREATE POLICY "Profiles are publicly readable" ON public.profiles FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public can view published events" ON public.events;
CREATE POLICY "Public can view published events" ON public.events FOR SELECT TO authenticated, anon USING ((status = 'published'::public.event_status));

DROP POLICY IF EXISTS "Published campaign templates are publicly readable" ON public.campaign_templates;
CREATE POLICY "Published campaign templates are publicly readable" ON public.campaign_templates FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.campaigns c
  WHERE ((c.id = campaign_templates.campaign_id) AND ((c.status = 'published'::public.campaign_status) OR (c.creator_id = auth.uid()))))));

DROP POLICY IF EXISTS "Published campaigns are publicly readable" ON public.campaigns;
CREATE POLICY "Published campaigns are publicly readable" ON public.campaigns FOR SELECT USING (((status = 'published'::public.campaign_status) OR (creator_id = auth.uid())));

DROP POLICY IF EXISTS "Published events are publicly readable" ON public.events;
CREATE POLICY "Published events are publicly readable" ON public.events FOR SELECT USING (((status = 'published'::public.event_status) OR (creator_id = auth.uid())));

DROP POLICY IF EXISTS "Users can create campaigns" ON public.campaigns;
CREATE POLICY "Users can create campaigns" ON public.campaigns FOR INSERT TO authenticated WITH CHECK ((creator_id = auth.uid()));

DROP POLICY IF EXISTS "Users can create events" ON public.events;
CREATE POLICY "Users can create events" ON public.events FOR INSERT TO authenticated WITH CHECK ((creator_id = auth.uid()));

DROP POLICY IF EXISTS "Users can create their own profile" ON public.profiles;
CREATE POLICY "Users can create their own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK ((auth.uid() = id));

DROP POLICY IF EXISTS "Users can delete own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users can delete own push subscriptions" ON public.push_subscriptions FOR DELETE TO authenticated USING ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can insert own notification preferences" ON public.notification_preferences;
CREATE POLICY "Users can insert own notification preferences" ON public.notification_preferences FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can insert own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users can insert own push subscriptions" ON public.push_subscriptions FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can remove saved events" ON public.saved_events;
CREATE POLICY "Users can remove saved events" ON public.saved_events FOR DELETE TO authenticated USING ((user_id = auth.uid()));

DROP POLICY IF EXISTS "Users can remove their own participation" ON public.event_participants;
CREATE POLICY "Users can remove their own participation" ON public.event_participants FOR DELETE TO authenticated USING ((user_id = auth.uid()));

DROP POLICY IF EXISTS "Users can save events" ON public.saved_events;
CREATE POLICY "Users can save events" ON public.saved_events FOR INSERT TO authenticated WITH CHECK ((user_id = auth.uid()));

DROP POLICY IF EXISTS "Users can update own notification preferences" ON public.notification_preferences;
CREATE POLICY "Users can update own notification preferences" ON public.notification_preferences FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
CREATE POLICY "Users can update own notifications" ON public.notifications FOR UPDATE TO authenticated USING ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can update own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users can update own push subscriptions" ON public.push_subscriptions FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can update their notifications" ON public.notifications;
CREATE POLICY "Users can update their notifications" ON public.notifications FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile" ON public.profiles FOR UPDATE TO authenticated USING ((auth.uid() = id)) WITH CHECK ((auth.uid() = id));

DROP POLICY IF EXISTS "Users can view own notification events" ON public.notification_events;
CREATE POLICY "Users can view own notification events" ON public.notification_events FOR SELECT TO authenticated USING ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can view own notification preferences" ON public.notification_preferences;
CREATE POLICY "Users can view own notification preferences" ON public.notification_preferences FOR SELECT TO authenticated USING ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
CREATE POLICY "Users can view own notifications" ON public.notifications FOR SELECT TO authenticated USING ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can view own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users can view own push subscriptions" ON public.push_subscriptions FOR SELECT TO authenticated USING ((auth.uid() = user_id));

DROP POLICY IF EXISTS "Users can view their notifications" ON public.notifications;
CREATE POLICY "Users can view their notifications" ON public.notifications FOR SELECT TO authenticated USING ((user_id = auth.uid()));

DROP POLICY IF EXISTS "Users can view their reports" ON public.reports;
CREATE POLICY "Users can view their reports" ON public.reports FOR SELECT TO authenticated USING ((reporter_id = auth.uid()));

DROP POLICY IF EXISTS "Users can view their saved events" ON public.saved_events;
CREATE POLICY "Users can view their saved events" ON public.saved_events FOR SELECT TO authenticated USING ((user_id = auth.uid()));

-- 11. Function Grants

REVOKE ALL ON FUNCTION public.create_my_notification(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, JSONB, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_my_notification(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, JSONB, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.expire_old_notifications() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.expire_old_notifications() TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.track_campaign_event(UUID, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_campaign_event(UUID, TEXT, TEXT, JSONB) TO anon, authenticated, service_role;

-- 12. Storage Buckets and Policies

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('avatars', 'avatars', true),
  ('campaign-assets', 'campaign-assets', true),
  ('event-covers', 'event-covers', true)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  DROP POLICY IF EXISTS "Allow authenticated updates to avatars" ON storage.objects;
  CREATE POLICY "Allow authenticated updates to avatars" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'avatars'::text);

  DROP POLICY IF EXISTS "Allow authenticated updates to event-covers" ON storage.objects;
  CREATE POLICY "Allow authenticated updates to event-covers" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'event-covers'::text);

  DROP POLICY IF EXISTS "Allow authenticated uploads to avatars" ON storage.objects;
  CREATE POLICY "Allow authenticated uploads to avatars" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'avatars'::text);

  DROP POLICY IF EXISTS "Allow authenticated uploads to event-covers" ON storage.objects;
  CREATE POLICY "Allow authenticated uploads to event-covers" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'event-covers'::text);

  DROP POLICY IF EXISTS "Allow public select on avatars" ON storage.objects;
  CREATE POLICY "Allow public select on avatars" ON storage.objects FOR SELECT TO public USING (bucket_id = 'avatars'::text);

  DROP POLICY IF EXISTS "Allow public select on event-covers" ON storage.objects;
  CREATE POLICY "Allow public select on event-covers" ON storage.objects FOR SELECT TO public USING (bucket_id = 'event-covers'::text);

  DROP POLICY IF EXISTS "Public can view avatars" ON storage.objects;
  CREATE POLICY "Public can view avatars" ON storage.objects FOR SELECT TO public USING (bucket_id = 'avatars'::text);

  DROP POLICY IF EXISTS "Public can view campaign assets" ON storage.objects;
  CREATE POLICY "Public can view campaign assets" ON storage.objects FOR SELECT TO public USING (bucket_id = 'campaign-assets'::text);

  DROP POLICY IF EXISTS "Public can view event covers" ON storage.objects;
  CREATE POLICY "Public can view event covers" ON storage.objects FOR SELECT TO public USING (bucket_id = 'event-covers'::text);

  DROP POLICY IF EXISTS "Users can delete avatars" ON storage.objects;
  CREATE POLICY "Users can delete avatars" ON storage.objects FOR DELETE TO authenticated USING ((bucket_id = 'avatars'::text) AND (owner_id = (auth.uid())::text));

  DROP POLICY IF EXISTS "Users can delete campaign assets" ON storage.objects;
  CREATE POLICY "Users can delete campaign assets" ON storage.objects FOR DELETE TO authenticated USING ((bucket_id = 'campaign-assets'::text) AND (owner_id = (auth.uid())::text));

  DROP POLICY IF EXISTS "Users can delete event covers" ON storage.objects;
  CREATE POLICY "Users can delete event covers" ON storage.objects FOR DELETE TO authenticated USING ((bucket_id = 'event-covers'::text) AND (owner_id = (auth.uid())::text));

  DROP POLICY IF EXISTS "Users can update avatars" ON storage.objects;
  CREATE POLICY "Users can update avatars" ON storage.objects FOR UPDATE TO authenticated USING ((bucket_id = 'avatars'::text) AND (owner_id = (auth.uid())::text)) WITH CHECK ((bucket_id = 'avatars'::text) AND (owner_id = (auth.uid())::text));

  DROP POLICY IF EXISTS "Users can update campaign assets" ON storage.objects;
  CREATE POLICY "Users can update campaign assets" ON storage.objects FOR UPDATE TO authenticated USING ((bucket_id = 'campaign-assets'::text) AND (owner_id = (auth.uid())::text)) WITH CHECK ((bucket_id = 'campaign-assets'::text) AND (owner_id = (auth.uid())::text));

  DROP POLICY IF EXISTS "Users can update event covers" ON storage.objects;
  CREATE POLICY "Users can update event covers" ON storage.objects FOR UPDATE TO authenticated USING ((bucket_id = 'event-covers'::text) AND (owner_id = (auth.uid())::text)) WITH CHECK ((bucket_id = 'event-covers'::text) AND (owner_id = (auth.uid())::text));

  DROP POLICY IF EXISTS "Users can upload avatars" ON storage.objects;
  CREATE POLICY "Users can upload avatars" ON storage.objects FOR INSERT TO authenticated WITH CHECK ((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text));

  DROP POLICY IF EXISTS "Users can upload campaign assets" ON storage.objects;
  CREATE POLICY "Users can upload campaign assets" ON storage.objects FOR INSERT TO authenticated WITH CHECK ((bucket_id = 'campaign-assets'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text));

  DROP POLICY IF EXISTS "Users can upload event covers" ON storage.objects;
  CREATE POLICY "Users can upload event covers" ON storage.objects FOR INSERT TO authenticated WITH CHECK ((bucket_id = 'event-covers'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text));
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping storage.objects policies due to insufficient privileges';
END $$;

-- 13. Realtime Publication

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'notifications'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping supabase_realtime publication update due to insufficient privileges';
END $$;

-- 14. Seed Lookup Categories

INSERT INTO public.categories (id, name, slug)
VALUES
  ('551a67d0-49e7-4b93-aff8-ab0c11fe62e5', 'Business', 'business'),
  ('d37b5d31-b46f-4b91-84f4-0574a9837dce', 'Church', 'church'),
  ('0a9432d0-053e-4b85-8104-7778a68d1486', 'Conference', 'conference'),
  ('a56220c8-101a-4080-a258-f552a77dd687', 'Creative', 'creative'),
  ('860fd764-8074-42da-94cc-ec942aa5244d', 'Education', 'education'),
  ('d604e353-163c-4dca-b5e5-1cbdc687a2a6', 'Music', 'music'),
  ('9a430327-a056-41fd-aec0-74dbcc75bd06', 'Networking', 'networking'),
  ('40f95524-750f-4ec0-8b75-ca4c22753e33', 'Other', 'other'),
  ('4ec41503-54c3-41a6-9b83-73350b9df2ea', 'Technology', 'technology'),
  ('51c22a59-b2d3-420b-b020-6c0a460dd93c', 'Workshop', 'workshop')
ON CONFLICT DO NOTHING;

INSERT INTO public.event_categories (id, name, slug)
VALUES
  ('f90eff7b-0f4e-4837-9c46-5c4b54ba271b', 'Business', 'business'),
  ('176e6246-ed51-4949-9f4e-4b66cb4e82a4', 'Career', 'career'),
  ('02d25f6e-148f-4a2b-a113-30ab22bb4c9c', 'Church', 'church'),
  ('f8055d49-77a4-442d-9bbe-75c2f89918a4', 'Community', 'community'),
  ('0e6310bf-c049-4d3a-9d84-55145fe9b161', 'Conference', 'conference'),
  ('140a1405-dadc-4845-878f-a018126f80a5', 'Creative', 'creative'),
  ('296a879b-66c7-46cb-bd65-23960788fa1c', 'Education', 'education'),
  ('f663d66c-8b2f-43d7-ae46-bd20d3d6bbf6', 'Fashion', 'fashion'),
  ('f545c16d-c53c-4a1e-961f-fca961a6ef2a', 'Health', 'health'),
  ('df81fc8b-af1f-4e4f-bfc2-59c7afbabc35', 'Music', 'music'),
  ('1f6b84f6-9c73-4591-ae34-bf31d426b363', 'Networking', 'networking'),
  ('db58c423-4a40-474a-b098-223ea7a855cb', 'Other', 'other'),
  ('7481f4e5-a0c6-4859-8d22-63f07408314a', 'Sports', 'sports'),
  ('596e916e-8a47-4f97-be6b-d8d5efe415e1', 'Technology', 'technology')
ON CONFLICT DO NOTHING;

COMMIT;
