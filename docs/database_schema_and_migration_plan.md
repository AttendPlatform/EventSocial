# Database Schema Recovery, Compatibility Audit, and Migration Rollout Plan

## 1. Overview

This document captures the recovered production database schema for EventSocial (`gmkdagcxnxrfaxetqjpc`), compares it with staging (`azwavohmzsdfetsuzaju`), and defines the safe production migration sequence and rollback plan for PR #74 and PR #73.

## 2. Reorganized Migration History

The repository migration history in `supabase/migrations/` was repaired so a completely empty Supabase/PostgreSQL 17 instance can be built from scratch while preserving alignment with the 22 versions already recorded in production `supabase_migrations.schema_migrations`:

- `20260922202204_remote_schema.sql`: Recovered pre-2026-10-05 production baseline schema (enums, 16 core tables, constraints, indexes, 25 functions, table triggers, `auth.users` triggers, RLS policies, function grants, storage buckets and policies, `supabase_realtime` publication, lookup category seeds) plus the `20260922202204` `track_campaign_event` definition.
- `20260927020724_remote_schema.sql`: Restored `record_notification_event` function from production migration history.
- `20261005195800_v1_phase0_tables.sql` through `20261028140000_discover_query_performance_indexes.sql`: Existing phase-0 and security migrations.
- `20261028162857_remote.sql`: Restored security and Discover index reconciliation SQL from production migration history.
- `20261110100000_smart_notifications_foundation.sql` through `20261130100000_align_social_visibility_and_notification_status.sql`: Existing Smart Notifications, Promotions, Social Discovery, and Profile Controls migrations.
- `20261202000238_grant_authenticated_select_event_participants.sql`: Added missing migration record matching production `20261202000238`.
- `20261202100000_fix_profile_controls_and_social_visibility.sql`: Pending on production (included via `main` / PR #73).
- `20261204100000_harden_profile_notification_dispatch_and_blocking.sql`: Pending on production (PR #74: restricts privileged notification RPCs and `promote_scheduled_notifications` to `service_role`, revokes API-role execution on `dispatch_profile_update_notification`, adds bidirectional `profile_blocks` enforcement and least-privilege `SELECT` grants on `public_event_attendees`, pins `search_path` on `increment_campaign_metric`, fixes `track_campaign_event` JSON payload parsing for `create_notification_for_user`, and resolves ambiguous `connected_user_id` ON CONFLICT reference in `match_user_contacts`).

## 3. Production Database Structure (`gmkdagcxnxrfaxetqjpc`)

Snapshot inspected on 2026-12-08 (PostgreSQL 17.6): 7 enums, 29 tables, 1 view, 121 constraints, 129 indexes, 38 functions, 14 triggers, 93 RLS policies (75 `public`, 18 `storage`).

### 3.1 Extensions

| Extension | Schema | Version |
| --- | --- | --- |
| `pg_stat_statements` | `extensions` | `1.11` |
| `pgcrypto` | `extensions` | `1.3` |
| `plpgsql` | `pg_catalog` | `1.0` |
| `supabase_vault` | `vault` | `0.3.1` |
| `uuid-ossp` | `extensions` | `1.1` |

### 3.2 Enums

| Enum | Values |
| --- | --- |
| `public.campaign_status` | `draft`, `published`, `paused`, `archived` |
| `public.event_attendance_status` | `attending`, `registered`, `ticketed`, `cancelled`, `attended` |
| `public.event_participation_type` | `attendee`, `registrant`, `ticket_holder` |
| `public.event_status` | `draft`, `published`, `paused`, `rejected`, `archived`, `cancelled`, `completed` |
| `public.organizer_role` | `owner`, `organizer`, `manager`, `moderator` |
| `public.participation_model` | `free`, `registration`, `paid`, `external` |
| `public.report_status` | `pending`, `reviewed`, `resolved`, `dismissed` |

### 3.3 Tables, Columns, and Relationships

#### `public.abandoned_actions`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `user_id` | `uuid` | NO | - |
| `action_type` | `text` | NO | - |
| `event_id` | `uuid` | YES | - |
| `campaign_id` | `uuid` | YES | - |
| `draft_title` | `text` | YES | - |
| `draft_payload` | `jsonb` | NO | `'{}'::jsonb` |
| `resume_url` | `text` | NO | - |
| `last_progressed_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |
| `reminder_stage` | `integer` | NO | `0` |
| `last_reminded_at` | `timestamp with time zone` | YES | - |
| `recovered_at` | `timestamp with time zone` | YES | - |
| `status` | `text` | NO | `'active'::text` |
| `created_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |
| `updated_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `abandoned_actions_action_type_check` (`c`): `CHECK (action_type = ANY (ARRAY['event_draft'::text, 'campaign_draft'::text, 'incomplete_registration'::text, 'incomplete_profile'::text, 'unfinished_event_edit'::text]))`
- `abandoned_actions_status_check` (`c`): `CHECK (status = ANY (ARRAY['active'::text, 'recovered'::text, 'completed'::text, 'dismissed'::text, 'suppressed'::text]))`
- `abandoned_actions_campaign_id_fkey` (`f`): `FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE`
- `abandoned_actions_event_id_fkey` (`f`): `FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE`
- `abandoned_actions_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `abandoned_actions_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.admin_audit_logs`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `admin_id` | `uuid` | NO | - |
| `action` | `text` | NO | - |
| `target_type` | `text` | NO | - |
| `target_id` | `uuid` | YES | - |
| `metadata` | `jsonb` | NO | `'{}'::jsonb` |
| `created_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `admin_audit_logs_admin_id_fkey` (`f`): `FOREIGN KEY (admin_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `admin_audit_logs_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.admin_notification_settings`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `key` | `text` | NO | - |
| `value` | `jsonb` | NO | `'{}'::jsonb` |
| `updated_by` | `uuid` | YES | - |
| `updated_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `admin_notification_settings_updated_by_fkey` (`f`): `FOREIGN KEY (updated_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `admin_notification_settings_pkey` (`p`): `PRIMARY KEY (key)`

#### `public.analytics_events`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `event_id` | `uuid` | YES | - |
| `campaign_id` | `uuid` | YES | - |
| `user_id` | `uuid` | YES | - |
| `session_id` | `text` | YES | - |
| `event_type` | `text` | NO | - |
| `device` | `text` | YES | - |
| `country` | `text` | YES | - |
| `city` | `text` | YES | - |
| `referrer` | `text` | YES | - |
| `metadata` | `jsonb` | NO | `'{}'::jsonb` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints and foreign keys:

- `analytics_events_campaign_id_fkey` (`f`): `FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE`
- `analytics_events_event_id_fkey` (`f`): `FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE`
- `analytics_events_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE SET NULL`
- `analytics_events_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.banner_analytics`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `banner_id` | `uuid` | NO | - |
| `user_id` | `uuid` | YES | - |
| `event_type` | `text` | NO | - |
| `placement` | `text` | NO | - |
| `metadata` | `jsonb` | NO | `'{}'::jsonb` |
| `created_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `banner_analytics_event_type_check` (`c`): `CHECK (event_type = ANY (ARRAY['impression'::text, 'click'::text]))`
- `banner_analytics_placement_check` (`c`): `CHECK (placement = ANY (ARRAY['home'::text, 'discover'::text, 'both'::text]))`
- `banner_analytics_banner_id_fkey` (`f`): `FOREIGN KEY (banner_id) REFERENCES promotional_banners(id) ON DELETE CASCADE`
- `banner_analytics_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE SET NULL`
- `banner_analytics_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.campaign_analytics`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `campaign_id` | `uuid` | NO | - |
| `visitor_id` | `text` | NO | - |
| `event_type` | `text` | NO | - |
| `share_platform` | `text` | YES | - |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `source` | `text` | NO | `'direct'::text` |
| `metadata` | `jsonb` | YES | `'{}'::jsonb` |

Constraints and foreign keys:

- `campaign_analytics_event_type_check` (`c`): `CHECK (event_type = ANY (ARRAY['view'::text, 'generate'::text, 'download'::text, 'share'::text]))`
- `campaign_analytics_source_check` (`c`): `CHECK (source = ANY (ARRAY['discover'::text, 'whatsapp'::text, 'facebook'::text, 'x'::text, 'instagram'::text, 'telegram'::text, 'email'::text, 'direct'::text, 'other'::text]))`
- `campaign_analytics_campaign_id_fkey` (`f`): `FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE`
- `campaign_analytics_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.campaign_templates`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `campaign_id` | `uuid` | NO | - |
| `name` | `text` | NO | `'Default Template'::text` |
| `asset_url` | `text` | NO | - |
| `width` | `integer` | NO | - |
| `height` | `integer` | NO | - |
| `canvas_config` | `jsonb` | NO | `'{}'::jsonb` |
| `version` | `integer` | NO | `1` |
| `is_active` | `boolean` | NO | `true` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

Constraints and foreign keys:

- `template_dimensions_positive` (`c`): `CHECK (width > 0 AND height > 0)`
- `campaign_templates_campaign_id_fkey` (`f`): `FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE`
- `campaign_templates_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.campaigns`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `event_id` | `uuid` | YES | - |
| `creator_id` | `uuid` | NO | - |
| `title` | `text` | NO | - |
| `slug` | `text` | NO | - |
| `description` | `text` | YES | - |
| `status` | `campaign_status` | NO | `'draft'::campaign_status` |
| `views` | `integer` | NO | `0` |
| `generations` | `integer` | NO | `0` |
| `downloads` | `integer` | NO | `0` |
| `shares` | `integer` | NO | `0` |
| `participants` | `integer` | NO | `0` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |
| `profile_visibility` | `text` | YES | - |

Constraints and foreign keys:

- `campaigns_profile_visibility_check` (`c`): `CHECK (profile_visibility IS NULL OR (profile_visibility = ANY (ARRAY['public'::text, 'connections'::text, 'private'::text])))`
- `campaigns_creator_id_fkey` (`f`): `FOREIGN KEY (creator_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `campaigns_event_id_fkey` (`f`): `FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE`
- `campaigns_pkey` (`p`): `PRIMARY KEY (id)`
- `campaigns_slug_key` (`u`): `UNIQUE (slug)`

#### `public.categories`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `name` | `text` | NO | - |
| `slug` | `text` | NO | - |
| `description` | `text` | YES | - |
| `icon` | `text` | YES | - |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints and foreign keys:

- `categories_pkey` (`p`): `PRIMARY KEY (id)`
- `categories_name_key` (`u`): `UNIQUE (name)`
- `categories_slug_key` (`u`): `UNIQUE (slug)`

#### `public.contact_sync_attempts`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `user_id` | `uuid` | NO | - |
| `hash_count` | `integer` | NO | `0` |
| `created_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `contact_sync_attempts_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `contact_sync_attempts_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.event_categories`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `name` | `text` | NO | - |
| `slug` | `text` | NO | - |
| `description` | `text` | YES | - |
| `icon` | `text` | YES | - |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints and foreign keys:

- `event_categories_pkey` (`p`): `PRIMARY KEY (id)`
- `event_categories_name_key` (`u`): `UNIQUE (name)`
- `event_categories_slug_key` (`u`): `UNIQUE (slug)`

#### `public.event_organizers`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `event_id` | `uuid` | NO | - |
| `user_id` | `uuid` | NO | - |
| `role` | `organizer_role` | NO | `'organizer'::organizer_role` |
| `created_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `event_organizers_event_id_fkey` (`f`): `FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE`
- `event_organizers_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `event_organizers_pkey` (`p`): `PRIMARY KEY (id)`
- `event_organizers_event_user_unique` (`u`): `UNIQUE (event_id, user_id)`

#### `public.event_participants`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: INSERT; `authenticated`: DELETE, INSERT, SELECT, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `event_id` | `uuid` | NO | - |
| `user_id` | `uuid` | YES | - |
| `name` | `text` | YES | - |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `participation_type` | `event_participation_type` | NO | `'attendee'::event_participation_type` |
| `status` | `event_attendance_status` | NO | `'attending'::event_attendance_status` |
| `registration_data` | `jsonb` | NO | `'{}'::jsonb` |
| `profile_visibility` | `text` | YES | - |

Constraints and foreign keys:

- `event_participants_name_check` (`c`): `CHECK (user_id IS NOT NULL OR name IS NOT NULL AND length(TRIM(BOTH FROM name)) > 0)`
- `event_participants_profile_visibility_check` (`c`): `CHECK (profile_visibility IS NULL OR (profile_visibility = ANY (ARRAY['public'::text, 'connections'::text, 'private'::text])))`
- `event_participants_event_id_fkey` (`f`): `FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE`
- `event_participants_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE SET NULL`
- `event_participants_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.events`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `creator_id` | `uuid` | NO | - |
| `category_id` | `uuid` | YES | - |
| `title` | `text` | NO | - |
| `slug` | `text` | NO | - |
| `description` | `text` | YES | - |
| `cover_image` | `text` | YES | - |
| `venue_name` | `text` | YES | - |
| `address` | `text` | YES | - |
| `city` | `text` | YES | - |
| `state` | `text` | YES | - |
| `country` | `text` | YES | `'Nigeria'::text` |
| `latitude` | `double precision` | YES | - |
| `longitude` | `double precision` | YES | - |
| `is_online` | `boolean` | NO | `false` |
| `online_url` | `text` | YES | - |
| `start_at` | `timestamp with time zone` | NO | - |
| `end_at` | `timestamp with time zone` | YES | - |
| `status` | `event_status` | NO | `'draft'::event_status` |
| `views` | `integer` | NO | `0` |
| `participant_count` | `integer` | NO | `0` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |
| `participation_model` | `participation_model` | NO | `'free'::participation_model` |
| `participation_config` | `jsonb` | NO | `'{}'::jsonb` |
| `allow_participant_campaigns` | `boolean` | NO | `true` |
| `location_place_id` | `text` | YES | - |

Constraints and foreign keys:

- `events_end_after_start` (`c`): `CHECK (end_at IS NULL OR end_at >= start_at)`
- `events_category_id_fkey` (`f`): `FOREIGN KEY (category_id) REFERENCES event_categories(id) ON DELETE SET NULL`
- `events_creator_id_fkey` (`f`): `FOREIGN KEY (creator_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `events_pkey` (`p`): `PRIMARY KEY (id)`
- `events_slug_key` (`u`): `UNIQUE (slug)`

#### `public.featured_events`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `event_id` | `uuid` | NO | - |
| `priority` | `text` | NO | `'standard'::text` |
| `promotional_message` | `text` | YES | - |
| `promotional_image_url` | `text` | YES | - |
| `target_audience` | `jsonb` | NO | `'{}'::jsonb` |
| `notification_channels` | `text[]` | NO | `ARRAY['in_app'::text, 'push'::text]` |
| `notification_mode` | `text` | NO | `'platform_only'::text` |
| `scheduled_notification_at` | `timestamp with time zone` | YES | - |
| `start_at` | `timestamp with time zone` | NO | - |
| `end_at` | `timestamp with time zone` | NO | - |
| `status` | `text` | NO | `'active'::text` |
| `views_count` | `integer` | NO | `0` |
| `clicks_count` | `integer` | NO | `0` |
| `saves_count` | `integer` | NO | `0` |
| `registrations_count` | `integer` | NO | `0` |
| `created_by` | `uuid` | YES | - |
| `created_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |
| `updated_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `chk_featured_events_window` (`c`): `CHECK (end_at > start_at)`
- `featured_events_notification_mode_check` (`c`): `CHECK (notification_mode = ANY (ARRAY['platform_only'::text, 'selected_audience'::text, 'broad_announcement'::text, 'scheduled_campaign'::text]))`
- `featured_events_priority_check` (`c`): `CHECK (priority = ANY (ARRAY['standard'::text, 'high_priority'::text, 'campaign_level'::text]))`
- `featured_events_status_check` (`c`): `CHECK (status = ANY (ARRAY['draft'::text, 'active'::text, 'paused'::text, 'expired'::text, 'archived'::text]))`
- `featured_events_created_by_fkey` (`f`): `FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `featured_events_event_id_fkey` (`f`): `FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE`
- `featured_events_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.notification_events`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `user_id` | `uuid` | YES | - |
| `event_type` | `text` | NO | - |
| `event_id` | `uuid` | YES | - |
| `campaign_id` | `uuid` | YES | - |
| `metadata` | `jsonb` | NO | `'{}'::jsonb` |
| `dedupe_key` | `text` | YES | - |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints and foreign keys:

- `notification_events_campaign_id_fkey` (`f`): `FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE`
- `notification_events_event_id_fkey` (`f`): `FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE`
- `notification_events_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE`
- `notification_events_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.notification_preferences`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `user_id` | `uuid` | NO | - |
| `event_reminders` | `boolean` | NO | `true` |
| `new_events` | `boolean` | NO | `true` |
| `trending_events` | `boolean` | NO | `true` |
| `campaign_activity` | `boolean` | NO | `true` |
| `campaign_milestones` | `boolean` | NO | `true` |
| `recommendations` | `boolean` | NO | `true` |
| `campaign_insights` | `boolean` | NO | `true` |
| `push_enabled` | `boolean` | NO | `false` |
| `email_enabled` | `boolean` | NO | `false` |
| `smart_notifications` | `boolean` | NO | `true` |
| `quiet_hours_enabled` | `boolean` | NO | `false` |
| `quiet_hours_start` | `time without time zone` | YES | - |
| `quiet_hours_end` | `time without time zone` | YES | - |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |
| `timezone` | `text` | NO | `'Africa/Lagos'::text` |
| `abandoned_reminders_enabled` | `boolean` | NO | `true` |
| `social_notifications_enabled` | `boolean` | NO | `true` |
| `max_daily_notifications` | `integer` | NO | `5` |

Constraints and foreign keys:

- `notification_preferences_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE`
- `notification_preferences_pkey` (`p`): `PRIMARY KEY (user_id)`

#### `public.notification_templates`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `type` | `text` | NO | - |
| `category` | `text` | NO | `'general'::text` |
| `title_template` | `text` | NO | - |
| `message_template` | `text` | NO | - |
| `action_label` | `text` | YES | - |
| `is_smart` | `boolean` | NO | `true` |
| `is_active` | `boolean` | NO | `true` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

Constraints and foreign keys:

- `notification_templates_pkey` (`p`): `PRIMARY KEY (id)`
- `notification_templates_type_key` (`u`): `UNIQUE (type)`

#### `public.notifications`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `user_id` | `uuid` | NO | - |
| `title` | `text` | NO | - |
| `message` | `text` | YES | - |
| `type` | `text` | YES | - |
| `link` | `text` | YES | - |
| `is_read` | `boolean` | NO | `false` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `status` | `text` | YES | `'sent'::text` |
| `category` | `text` | YES | `'general'::text` |
| `action_url` | `text` | YES | - |
| `action_label` | `text` | YES | - |
| `event_id` | `uuid` | YES | - |
| `campaign_id` | `uuid` | YES | - |
| `metadata` | `jsonb` | YES | `'{}'::jsonb` |
| `delivery_channel` | `text` | YES | `'in_app'::text` |
| `scheduled_for` | `timestamp with time zone` | YES | - |
| `sent_at` | `timestamp with time zone` | YES | - |
| `read_at` | `timestamp with time zone` | YES | - |
| `expires_at` | `timestamp with time zone` | YES | - |
| `dedupe_key` | `text` | YES | - |
| `priority` | `text` | NO | `'normal'::text` |
| `image_url` | `text` | YES | - |
| `image_alt` | `text` | YES | - |
| `presentation_format` | `text` | NO | `'text'::text` |
| `why_recommended` | `text` | YES | - |
| `dismissed_at` | `timestamp with time zone` | YES | - |
| `retry_count` | `integer` | NO | `0` |
| `delivery_error` | `text` | YES | - |

Constraints and foreign keys:

- `chk_notifications_presentation_format` (`c`): `CHECK (presentation_format = ANY (ARRAY['text'::text, 'image_popup'::text, 'featured_event'::text, 'banner'::text, 'social'::text, 'reminder'::text, 'organizer_insight'::text, 'system_announcement'::text]))`
- `notifications_delivery_channel_check` (`c`): `CHECK (delivery_channel = ANY (ARRAY['in_app'::text, 'push'::text, 'email'::text, 'whatsapp'::text]))`
- `notifications_priority_check` (`c`): `CHECK (priority = ANY (ARRAY['low'::text, 'normal'::text, 'high'::text, 'urgent'::text]))`
- `notifications_status_check` (`c`): `CHECK (status = ANY (ARRAY['unread'::text, 'read'::text, 'scheduled'::text, 'sent'::text, 'suppressed'::text, 'expired'::text, 'dismissed'::text]))`
- `notifications_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `notifications_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.profile_blocks`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `blocker_id` | `uuid` | NO | - |
| `blocked_profile_id` | `uuid` | NO | - |
| `created_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `profile_blocks_not_self` (`c`): `CHECK (blocker_id <> blocked_profile_id)`
- `profile_blocks_blocked_profile_id_fkey` (`f`): `FOREIGN KEY (blocked_profile_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `profile_blocks_blocker_id_fkey` (`f`): `FOREIGN KEY (blocker_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `profile_blocks_pkey` (`p`): `PRIMARY KEY (id)`
- `profile_blocks_unique` (`u`): `UNIQUE (blocker_id, blocked_profile_id)`

#### `public.profile_notification_subscriptions`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `subscriber_id` | `uuid` | NO | - |
| `profile_id` | `uuid` | NO | - |
| `new_events` | `boolean` | NO | `true` |
| `campaigns_joined` | `boolean` | NO | `true` |
| `events_attended` | `boolean` | NO | `false` |
| `delivery_mode` | `text` | NO | `'prioritized'::text` |
| `is_enabled` | `boolean` | NO | `true` |
| `created_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `profile_notification_subscriptions_delivery_mode_check` (`c`): `CHECK (delivery_mode = ANY (ARRAY['highlights'::text, 'prioritized'::text]))`
- `profile_notification_subscriptions_not_self` (`c`): `CHECK (subscriber_id <> profile_id)`
- `profile_notification_subscriptions_profile_id_fkey` (`f`): `FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `profile_notification_subscriptions_subscriber_id_fkey` (`f`): `FOREIGN KEY (subscriber_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `profile_notification_subscriptions_pkey` (`p`): `PRIMARY KEY (id)`
- `profile_notification_subscriptions_unique` (`u`): `UNIQUE (subscriber_id, profile_id)`

#### `public.profiles`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | - |
| `username` | `text` | YES | - |
| `display_name` | `text` | YES | - |
| `bio` | `text` | YES | - |
| `avatar_url` | `text` | YES | - |
| `website` | `text` | YES | - |
| `city` | `text` | YES | - |
| `state` | `text` | YES | - |
| `country` | `text` | YES | `'Nigeria'::text` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |
| `cover_url` | `text` | YES | - |
| `location` | `text` | YES | - |
| `twitter` | `text` | YES | - |
| `full_name` | `text` | YES | - |
| `name` | `text` | YES | - |
| `is_platform_admin` | `boolean` | NO | `false` |
| `attendance_visibility` | `text` | NO | `'public'::text` |
| `allow_social_notifications` | `boolean` | NO | `true` |
| `allow_social_recommendations` | `boolean` | NO | `true` |
| `allow_contact_discovery` | `boolean` | NO | `false` |
| `contact_discovery_consented_at` | `timestamp with time zone` | YES | - |

Constraints and foreign keys:

- `chk_profiles_attendance_visibility` (`c`): `CHECK (attendance_visibility = ANY (ARRAY['public'::text, 'connections'::text, 'private'::text]))`
- `profiles_id_fkey` (`f`): `FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE`
- `profiles_pkey` (`p`): `PRIMARY KEY (id)`
- `profiles_username_key` (`u`): `UNIQUE (username)`

#### `public.promotional_banners`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `title` | `text` | NO | - |
| `description` | `text` | YES | - |
| `image_url` | `text` | NO | - |
| `mobile_image_url` | `text` | YES | - |
| `desktop_image_url` | `text` | YES | - |
| `cta_label` | `text` | YES | - |
| `destination_url` | `text` | NO | - |
| `placement` | `text` | NO | `'both'::text` |
| `slot_type` | `text` | NO | `'hero'::text` |
| `priority` | `integer` | NO | `1` |
| `targeting_rules` | `jsonb` | NO | `'{}'::jsonb` |
| `start_at` | `timestamp with time zone` | NO | - |
| `end_at` | `timestamp with time zone` | NO | - |
| `status` | `text` | NO | `'draft'::text` |
| `impressions_count` | `integer` | NO | `0` |
| `clicks_count` | `integer` | NO | `0` |
| `created_by` | `uuid` | YES | - |
| `created_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |
| `updated_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `chk_promotional_banners_window` (`c`): `CHECK (end_at > start_at)`
- `promotional_banners_placement_check` (`c`): `CHECK (placement = ANY (ARRAY['home'::text, 'discover'::text, 'both'::text]))`
- `promotional_banners_status_check` (`c`): `CHECK (status = ANY (ARRAY['draft'::text, 'published'::text, 'paused'::text, 'archived'::text]))`
- `promotional_banners_created_by_fkey` (`f`): `FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `promotional_banners_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.push_subscriptions`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `user_id` | `uuid` | NO | - |
| `endpoint` | `text` | NO | - |
| `p256dh` | `text` | YES | - |
| `auth` | `text` | YES | - |
| `user_agent` | `text` | YES | - |
| `is_active` | `boolean` | NO | `true` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

Constraints and foreign keys:

- `push_subscriptions_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE`
- `push_subscriptions_pkey` (`p`): `PRIMARY KEY (id)`
- `push_subscriptions_user_id_endpoint_key` (`u`): `UNIQUE (user_id, endpoint)`

#### `public.reports`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `reporter_id` | `uuid` | YES | - |
| `event_id` | `uuid` | YES | - |
| `campaign_id` | `uuid` | YES | - |
| `reason` | `text` | NO | - |
| `description` | `text` | YES | - |
| `status` | `report_status` | NO | `'pending'::report_status` |
| `reviewed_by` | `uuid` | YES | - |
| `reviewed_at` | `timestamp with time zone` | YES | - |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `profile_id` | `uuid` | YES | - |

Constraints and foreign keys:

- `reports_campaign_id_fkey` (`f`): `FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE`
- `reports_event_id_fkey` (`f`): `FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE`
- `reports_profile_id_fkey` (`f`): `FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `reports_reporter_id_fkey` (`f`): `FOREIGN KEY (reporter_id) REFERENCES profiles(id) ON DELETE SET NULL`
- `reports_reviewed_by_fkey` (`f`): `FOREIGN KEY (reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `reports_pkey` (`p`): `PRIMARY KEY (id)`

#### `public.saved_campaigns`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `user_id` | `uuid` | NO | - |
| `campaign_id` | `uuid` | NO | - |
| `created_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `saved_campaigns_campaign_id_fkey` (`f`): `FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE`
- `saved_campaigns_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `saved_campaigns_pkey` (`p`): `PRIMARY KEY (id)`
- `saved_campaigns_user_campaign_unique` (`u`): `UNIQUE (user_id, campaign_id)`

#### `public.saved_events`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `user_id` | `uuid` | NO | - |
| `event_id` | `uuid` | NO | - |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints and foreign keys:

- `saved_events_event_id_fkey` (`f`): `FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE`
- `saved_events_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `saved_events_pkey` (`p`): `PRIMARY KEY (id)`
- `saved_events_user_id_event_id_key` (`u`): `UNIQUE (user_id, event_id)`

#### `public.user_connections`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `user_id` | `uuid` | NO | - |
| `connected_user_id` | `uuid` | NO | - |
| `source` | `text` | NO | `'contact_match'::text` |
| `created_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `chk_user_connection_not_self` (`c`): `CHECK (user_id <> connected_user_id)`
- `user_connections_source_check` (`c`): `CHECK (source = ANY (ARRAY['contact_match'::text, 'mutual_event'::text, 'manual'::text]))`
- `user_connections_connected_user_id_fkey` (`f`): `FOREIGN KEY (connected_user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `user_connections_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `user_connections_pkey` (`p`): `PRIMARY KEY (id)`
- `uq_user_connection` (`u`): `UNIQUE (user_id, connected_user_id)`

#### `public.user_contact_identifiers`

- Owner: `postgres` | RLS enabled: `True` | RLS forced: `False`
- Table grants: `anon`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `authenticated`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE; `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | `gen_random_uuid()` |
| `user_id` | `uuid` | NO | - |
| `identifier_type` | `text` | NO | - |
| `identifier_hash` | `text` | NO | - |
| `created_at` | `timestamp with time zone` | NO | `timezone('utc'::text, now())` |

Constraints and foreign keys:

- `user_contact_identifiers_identifier_type_check` (`c`): `CHECK (identifier_type = ANY (ARRAY['phone'::text, 'email'::text]))`
- `user_contact_identifiers_user_id_fkey` (`f`): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `user_contact_identifiers_pkey` (`p`): `PRIMARY KEY (id)`
- `uq_user_contact_identifier` (`u`): `UNIQUE (user_id, identifier_type, identifier_hash)`

### 3.4 Indexes

| Table | Index | Definition |
| --- | --- | --- |
| `abandoned_actions` | `abandoned_actions_pkey` | `CREATE UNIQUE INDEX abandoned_actions_pkey ON public.abandoned_actions USING btree (id)` |
| `abandoned_actions` | `idx_abandoned_actions_reminders` | `CREATE INDEX idx_abandoned_actions_reminders ON public.abandoned_actions USING btree (status, last_progressed_at) WHERE (status = 'active'::text)` |
| `abandoned_actions` | `idx_abandoned_actions_unique_progress` | `CREATE UNIQUE INDEX idx_abandoned_actions_unique_progress ON public.abandoned_actions USING btree (user_id, action_type, COALESCE(event_id, '00000000-0000-0000-0000-000000000000'::uuid), COALESCE(campaign_id, '00000000-0000-0000-0000-000000000000'::uuid))` |
| `abandoned_actions` | `idx_abandoned_actions_user_status` | `CREATE INDEX idx_abandoned_actions_user_status ON public.abandoned_actions USING btree (user_id, status)` |
| `admin_audit_logs` | `admin_audit_logs_pkey` | `CREATE UNIQUE INDEX admin_audit_logs_pkey ON public.admin_audit_logs USING btree (id)` |
| `admin_audit_logs` | `idx_admin_audit_logs_admin_created` | `CREATE INDEX idx_admin_audit_logs_admin_created ON public.admin_audit_logs USING btree (admin_id, created_at DESC)` |
| `admin_notification_settings` | `admin_notification_settings_pkey` | `CREATE UNIQUE INDEX admin_notification_settings_pkey ON public.admin_notification_settings USING btree (key)` |
| `analytics_events` | `analytics_events_pkey` | `CREATE UNIQUE INDEX analytics_events_pkey ON public.analytics_events USING btree (id)` |
| `analytics_events` | `idx_analytics_campaign` | `CREATE INDEX idx_analytics_campaign ON public.analytics_events USING btree (campaign_id)` |
| `analytics_events` | `idx_analytics_created` | `CREATE INDEX idx_analytics_created ON public.analytics_events USING btree (created_at)` |
| `analytics_events` | `idx_analytics_event` | `CREATE INDEX idx_analytics_event ON public.analytics_events USING btree (event_id)` |
| `analytics_events` | `idx_analytics_type` | `CREATE INDEX idx_analytics_type ON public.analytics_events USING btree (event_type)` |
| `banner_analytics` | `banner_analytics_pkey` | `CREATE UNIQUE INDEX banner_analytics_pkey ON public.banner_analytics USING btree (id)` |
| `banner_analytics` | `idx_banner_analytics_banner_event` | `CREATE INDEX idx_banner_analytics_banner_event ON public.banner_analytics USING btree (banner_id, event_type, created_at DESC)` |
| `campaign_analytics` | `campaign_analytics_campaign_id_idx` | `CREATE INDEX campaign_analytics_campaign_id_idx ON public.campaign_analytics USING btree (campaign_id)` |
| `campaign_analytics` | `campaign_analytics_created_at_idx` | `CREATE INDEX campaign_analytics_created_at_idx ON public.campaign_analytics USING btree (created_at)` |
| `campaign_analytics` | `campaign_analytics_event_type_idx` | `CREATE INDEX campaign_analytics_event_type_idx ON public.campaign_analytics USING btree (event_type)` |
| `campaign_analytics` | `campaign_analytics_pkey` | `CREATE UNIQUE INDEX campaign_analytics_pkey ON public.campaign_analytics USING btree (id)` |
| `campaign_analytics` | `campaign_analytics_source_idx` | `CREATE INDEX campaign_analytics_source_idx ON public.campaign_analytics USING btree (source)` |
| `campaign_analytics` | `campaign_analytics_visitor_id_idx` | `CREATE INDEX campaign_analytics_visitor_id_idx ON public.campaign_analytics USING btree (visitor_id)` |
| `campaign_templates` | `campaign_templates_pkey` | `CREATE UNIQUE INDEX campaign_templates_pkey ON public.campaign_templates USING btree (id)` |
| `campaign_templates` | `idx_campaign_templates_campaign_active` | `CREATE INDEX idx_campaign_templates_campaign_active ON public.campaign_templates USING btree (campaign_id, is_active, version DESC)` |
| `campaign_templates` | `idx_templates_campaign` | `CREATE INDEX idx_templates_campaign ON public.campaign_templates USING btree (campaign_id)` |
| `campaigns` | `campaigns_pkey` | `CREATE UNIQUE INDEX campaigns_pkey ON public.campaigns USING btree (id)` |
| `campaigns` | `campaigns_slug_key` | `CREATE UNIQUE INDEX campaigns_slug_key ON public.campaigns USING btree (slug)` |
| `campaigns` | `idx_campaigns_creator` | `CREATE INDEX idx_campaigns_creator ON public.campaigns USING btree (creator_id)` |
| `campaigns` | `idx_campaigns_event` | `CREATE INDEX idx_campaigns_event ON public.campaigns USING btree (event_id)` |
| `campaigns` | `idx_campaigns_event_id` | `CREATE INDEX idx_campaigns_event_id ON public.campaigns USING btree (event_id)` |
| `campaigns` | `idx_campaigns_status` | `CREATE INDEX idx_campaigns_status ON public.campaigns USING btree (status)` |
| `campaigns` | `idx_campaigns_status_created_at` | `CREATE INDEX idx_campaigns_status_created_at ON public.campaigns USING btree (status, created_at DESC)` |
| `categories` | `categories_name_key` | `CREATE UNIQUE INDEX categories_name_key ON public.categories USING btree (name)` |
| `categories` | `categories_pkey` | `CREATE UNIQUE INDEX categories_pkey ON public.categories USING btree (id)` |
| `categories` | `categories_slug_key` | `CREATE UNIQUE INDEX categories_slug_key ON public.categories USING btree (slug)` |
| `contact_sync_attempts` | `contact_sync_attempts_pkey` | `CREATE UNIQUE INDEX contact_sync_attempts_pkey ON public.contact_sync_attempts USING btree (id)` |
| `contact_sync_attempts` | `idx_contact_sync_attempts_user_created` | `CREATE INDEX idx_contact_sync_attempts_user_created ON public.contact_sync_attempts USING btree (user_id, created_at DESC)` |
| `event_categories` | `event_categories_name_key` | `CREATE UNIQUE INDEX event_categories_name_key ON public.event_categories USING btree (name)` |
| `event_categories` | `event_categories_pkey` | `CREATE UNIQUE INDEX event_categories_pkey ON public.event_categories USING btree (id)` |
| `event_categories` | `event_categories_slug_key` | `CREATE UNIQUE INDEX event_categories_slug_key ON public.event_categories USING btree (slug)` |
| `event_organizers` | `event_organizers_event_user_unique` | `CREATE UNIQUE INDEX event_organizers_event_user_unique ON public.event_organizers USING btree (event_id, user_id)` |
| `event_organizers` | `event_organizers_pkey` | `CREATE UNIQUE INDEX event_organizers_pkey ON public.event_organizers USING btree (id)` |
| `event_organizers` | `idx_event_organizers_event_id` | `CREATE INDEX idx_event_organizers_event_id ON public.event_organizers USING btree (event_id)` |
| `event_organizers` | `idx_event_organizers_user_id` | `CREATE INDEX idx_event_organizers_user_id ON public.event_organizers USING btree (user_id)` |
| `event_participants` | `event_participants_pkey` | `CREATE UNIQUE INDEX event_participants_pkey ON public.event_participants USING btree (id)` |
| `event_participants` | `idx_event_participants_event` | `CREATE INDEX idx_event_participants_event ON public.event_participants USING btree (event_id)` |
| `event_participants` | `idx_event_participants_event_id` | `CREATE INDEX idx_event_participants_event_id ON public.event_participants USING btree (event_id)` |
| `event_participants` | `idx_event_participants_event_user_unique` | `CREATE UNIQUE INDEX idx_event_participants_event_user_unique ON public.event_participants USING btree (event_id, user_id) WHERE (user_id IS NOT NULL)` |
| `event_participants` | `idx_event_participants_status` | `CREATE INDEX idx_event_participants_status ON public.event_participants USING btree (status)` |
| `event_participants` | `idx_event_participants_user` | `CREATE INDEX idx_event_participants_user ON public.event_participants USING btree (user_id)` |
| `event_participants` | `idx_event_participants_user_id` | `CREATE INDEX idx_event_participants_user_id ON public.event_participants USING btree (user_id)` |
| `events` | `events_pkey` | `CREATE UNIQUE INDEX events_pkey ON public.events USING btree (id)` |
| `events` | `events_slug_key` | `CREATE UNIQUE INDEX events_slug_key ON public.events USING btree (slug)` |
| `events` | `idx_events_category` | `CREATE INDEX idx_events_category ON public.events USING btree (category_id)` |
| `events` | `idx_events_category_id` | `CREATE INDEX idx_events_category_id ON public.events USING btree (category_id)` |
| `events` | `idx_events_city` | `CREATE INDEX idx_events_city ON public.events USING btree (city)` |
| `events` | `idx_events_coordinates` | `CREATE INDEX idx_events_coordinates ON public.events USING btree (latitude, longitude) WHERE ((latitude IS NOT NULL) AND (longitude IS NOT NULL))` |
| `events` | `idx_events_creator` | `CREATE INDEX idx_events_creator ON public.events USING btree (creator_id)` |
| `events` | `idx_events_creator_id` | `CREATE INDEX idx_events_creator_id ON public.events USING btree (creator_id)` |
| `events` | `idx_events_is_online` | `CREATE INDEX idx_events_is_online ON public.events USING btree (is_online)` |
| `events` | `idx_events_location` | `CREATE INDEX idx_events_location ON public.events USING btree (country, state, city)` |
| `events` | `idx_events_start_at` | `CREATE INDEX idx_events_start_at ON public.events USING btree (start_at)` |
| `events` | `idx_events_status` | `CREATE INDEX idx_events_status ON public.events USING btree (status)` |
| `events` | `idx_events_status_start_at` | `CREATE INDEX idx_events_status_start_at ON public.events USING btree (status, start_at)` |
| `featured_events` | `featured_events_pkey` | `CREATE UNIQUE INDEX featured_events_pkey ON public.featured_events USING btree (id)` |
| `featured_events` | `idx_featured_events_active_window` | `CREATE INDEX idx_featured_events_active_window ON public.featured_events USING btree (status, start_at, end_at)` |
| `featured_events` | `idx_featured_events_event_id` | `CREATE INDEX idx_featured_events_event_id ON public.featured_events USING btree (event_id)` |
| `notification_events` | `idx_notification_events_campaign_created` | `CREATE INDEX idx_notification_events_campaign_created ON public.notification_events USING btree (campaign_id, created_at DESC)` |
| `notification_events` | `idx_notification_events_type_created` | `CREATE INDEX idx_notification_events_type_created ON public.notification_events USING btree (event_type, created_at DESC)` |
| `notification_events` | `idx_notification_events_user_created` | `CREATE INDEX idx_notification_events_user_created ON public.notification_events USING btree (user_id, created_at DESC)` |
| `notification_events` | `notification_events_campaign_idx` | `CREATE INDEX notification_events_campaign_idx ON public.notification_events USING btree (campaign_id, created_at DESC)` |
| `notification_events` | `notification_events_campaign_type_idx` | `CREATE INDEX notification_events_campaign_type_idx ON public.notification_events USING btree (campaign_id, event_type)` |
| `notification_events` | `notification_events_dedupe_idx` | `CREATE UNIQUE INDEX notification_events_dedupe_idx ON public.notification_events USING btree (dedupe_key) WHERE (dedupe_key IS NOT NULL)` |
| `notification_events` | `notification_events_pkey` | `CREATE UNIQUE INDEX notification_events_pkey ON public.notification_events USING btree (id)` |
| `notification_events` | `notification_events_type_created_idx` | `CREATE INDEX notification_events_type_created_idx ON public.notification_events USING btree (event_type, created_at DESC)` |
| `notification_events` | `notification_events_type_idx` | `CREATE INDEX notification_events_type_idx ON public.notification_events USING btree (event_type, created_at DESC)` |
| `notification_events` | `notification_events_user_idx` | `CREATE INDEX notification_events_user_idx ON public.notification_events USING btree (user_id, created_at DESC)` |
| `notification_preferences` | `notification_preferences_pkey` | `CREATE UNIQUE INDEX notification_preferences_pkey ON public.notification_preferences USING btree (user_id)` |
| `notification_preferences` | `notification_preferences_user_idx` | `CREATE INDEX notification_preferences_user_idx ON public.notification_preferences USING btree (user_id)` |
| `notification_templates` | `idx_notification_templates_type` | `CREATE UNIQUE INDEX idx_notification_templates_type ON public.notification_templates USING btree (type)` |
| `notification_templates` | `notification_templates_active_idx` | `CREATE INDEX notification_templates_active_idx ON public.notification_templates USING btree (is_active)` |
| `notification_templates` | `notification_templates_pkey` | `CREATE UNIQUE INDEX notification_templates_pkey ON public.notification_templates USING btree (id)` |
| `notification_templates` | `notification_templates_type_key` | `CREATE UNIQUE INDEX notification_templates_type_key ON public.notification_templates USING btree (type)` |
| `notifications` | `idx_notifications_campaign` | `CREATE INDEX idx_notifications_campaign ON public.notifications USING btree (campaign_id)` |
| `notifications` | `idx_notifications_scheduled` | `CREATE INDEX idx_notifications_scheduled ON public.notifications USING btree (scheduled_for) WHERE (status = 'scheduled'::text)` |
| `notifications` | `idx_notifications_unread` | `CREATE INDEX idx_notifications_unread ON public.notifications USING btree (user_id, is_read)` |
| `notifications` | `idx_notifications_user` | `CREATE INDEX idx_notifications_user ON public.notifications USING btree (user_id)` |
| `notifications` | `idx_notifications_user_created` | `CREATE INDEX idx_notifications_user_created ON public.notifications USING btree (user_id, created_at DESC)` |
| `notifications` | `idx_notifications_user_dedupe` | `CREATE UNIQUE INDEX idx_notifications_user_dedupe ON public.notifications USING btree (user_id, dedupe_key) WHERE (dedupe_key IS NOT NULL)` |
| `notifications` | `idx_notifications_user_read` | `CREATE INDEX idx_notifications_user_read ON public.notifications USING btree (user_id, is_read)` |
| `notifications` | `idx_notifications_user_status` | `CREATE INDEX idx_notifications_user_status ON public.notifications USING btree (user_id, status)` |
| `notifications` | `notifications_campaign_id_idx` | `CREATE INDEX notifications_campaign_id_idx ON public.notifications USING btree (campaign_id)` |
| `notifications` | `notifications_created_at_idx` | `CREATE INDEX notifications_created_at_idx ON public.notifications USING btree (created_at DESC)` |
| `notifications` | `notifications_event_id_idx` | `CREATE INDEX notifications_event_id_idx ON public.notifications USING btree (event_id)` |
| `notifications` | `notifications_pkey` | `CREATE UNIQUE INDEX notifications_pkey ON public.notifications USING btree (id)` |
| `notifications` | `notifications_scheduled_for_idx` | `CREATE INDEX notifications_scheduled_for_idx ON public.notifications USING btree (scheduled_for)` |
| `notifications` | `notifications_user_category_created_idx` | `CREATE INDEX notifications_user_category_created_idx ON public.notifications USING btree (user_id, category, created_at DESC)` |
| `notifications` | `notifications_user_dedupe_idx` | `CREATE UNIQUE INDEX notifications_user_dedupe_idx ON public.notifications USING btree (user_id, dedupe_key) WHERE (dedupe_key IS NOT NULL)` |
| `notifications` | `notifications_user_status_idx` | `CREATE INDEX notifications_user_status_idx ON public.notifications USING btree (user_id, status)` |
| `notifications` | `notifications_user_unread_idx` | `CREATE INDEX notifications_user_unread_idx ON public.notifications USING btree (user_id, status, created_at DESC) WHERE (status = 'sent'::text)` |
| `profile_blocks` | `profile_blocks_pkey` | `CREATE UNIQUE INDEX profile_blocks_pkey ON public.profile_blocks USING btree (id)` |
| `profile_blocks` | `profile_blocks_unique` | `CREATE UNIQUE INDEX profile_blocks_unique ON public.profile_blocks USING btree (blocker_id, blocked_profile_id)` |
| `profile_notification_subscriptions` | `profile_notification_subscriptions_pkey` | `CREATE UNIQUE INDEX profile_notification_subscriptions_pkey ON public.profile_notification_subscriptions USING btree (id)` |
| `profile_notification_subscriptions` | `profile_notification_subscriptions_unique` | `CREATE UNIQUE INDEX profile_notification_subscriptions_unique ON public.profile_notification_subscriptions USING btree (subscriber_id, profile_id)` |
| `profiles` | `profiles_pkey` | `CREATE UNIQUE INDEX profiles_pkey ON public.profiles USING btree (id)` |
| `profiles` | `profiles_username_key` | `CREATE UNIQUE INDEX profiles_username_key ON public.profiles USING btree (username)` |
| `promotional_banners` | `idx_promotional_banners_active` | `CREATE INDEX idx_promotional_banners_active ON public.promotional_banners USING btree (status, placement, start_at, end_at)` |
| `promotional_banners` | `promotional_banners_pkey` | `CREATE UNIQUE INDEX promotional_banners_pkey ON public.promotional_banners USING btree (id)` |
| `push_subscriptions` | `push_subscriptions_active_idx` | `CREATE INDEX push_subscriptions_active_idx ON public.push_subscriptions USING btree (user_id, is_active)` |
| `push_subscriptions` | `push_subscriptions_pkey` | `CREATE UNIQUE INDEX push_subscriptions_pkey ON public.push_subscriptions USING btree (id)` |
| `push_subscriptions` | `push_subscriptions_user_id_endpoint_key` | `CREATE UNIQUE INDEX push_subscriptions_user_id_endpoint_key ON public.push_subscriptions USING btree (user_id, endpoint)` |
| `push_subscriptions` | `push_subscriptions_user_idx` | `CREATE INDEX push_subscriptions_user_idx ON public.push_subscriptions USING btree (user_id)` |
| `reports` | `idx_reports_profile_id` | `CREATE INDEX idx_reports_profile_id ON public.reports USING btree (profile_id) WHERE (profile_id IS NOT NULL)` |
| `reports` | `reports_pkey` | `CREATE UNIQUE INDEX reports_pkey ON public.reports USING btree (id)` |
| `saved_campaigns` | `idx_saved_campaigns_campaign_id` | `CREATE INDEX idx_saved_campaigns_campaign_id ON public.saved_campaigns USING btree (campaign_id)` |
| `saved_campaigns` | `idx_saved_campaigns_user_id` | `CREATE INDEX idx_saved_campaigns_user_id ON public.saved_campaigns USING btree (user_id)` |
| `saved_campaigns` | `saved_campaigns_pkey` | `CREATE UNIQUE INDEX saved_campaigns_pkey ON public.saved_campaigns USING btree (id)` |
| `saved_campaigns` | `saved_campaigns_user_campaign_unique` | `CREATE UNIQUE INDEX saved_campaigns_user_campaign_unique ON public.saved_campaigns USING btree (user_id, campaign_id)` |
| `saved_events` | `idx_saved_events_event` | `CREATE INDEX idx_saved_events_event ON public.saved_events USING btree (event_id)` |
| `saved_events` | `idx_saved_events_event_id` | `CREATE INDEX idx_saved_events_event_id ON public.saved_events USING btree (event_id)` |
| `saved_events` | `idx_saved_events_user` | `CREATE INDEX idx_saved_events_user ON public.saved_events USING btree (user_id)` |
| `saved_events` | `idx_saved_events_user_id` | `CREATE INDEX idx_saved_events_user_id ON public.saved_events USING btree (user_id)` |
| `saved_events` | `saved_events_pkey` | `CREATE UNIQUE INDEX saved_events_pkey ON public.saved_events USING btree (id)` |
| `saved_events` | `saved_events_user_id_event_id_key` | `CREATE UNIQUE INDEX saved_events_user_id_event_id_key ON public.saved_events USING btree (user_id, event_id)` |
| `user_connections` | `idx_user_connections_connected_user` | `CREATE INDEX idx_user_connections_connected_user ON public.user_connections USING btree (connected_user_id, user_id)` |
| `user_connections` | `idx_user_connections_user` | `CREATE INDEX idx_user_connections_user ON public.user_connections USING btree (user_id, connected_user_id)` |
| `user_connections` | `uq_user_connection` | `CREATE UNIQUE INDEX uq_user_connection ON public.user_connections USING btree (user_id, connected_user_id)` |
| `user_connections` | `user_connections_pkey` | `CREATE UNIQUE INDEX user_connections_pkey ON public.user_connections USING btree (id)` |
| `user_contact_identifiers` | `idx_user_contact_identifiers_hash` | `CREATE INDEX idx_user_contact_identifiers_hash ON public.user_contact_identifiers USING btree (identifier_type, identifier_hash)` |
| `user_contact_identifiers` | `uq_user_contact_identifier` | `CREATE UNIQUE INDEX uq_user_contact_identifier ON public.user_contact_identifiers USING btree (user_id, identifier_type, identifier_hash)` |
| `user_contact_identifiers` | `user_contact_identifiers_pkey` | `CREATE UNIQUE INDEX user_contact_identifiers_pkey ON public.user_contact_identifiers USING btree (id)` |

### 3.5 Views

- `public.public_event_attendees` (owner: `postgres`)

```sql
SELECT ep.id,
    ep.event_id,
    ep.user_id,
    ep.name,
    ep.status,
    ep.participation_type,
    ep.created_at,
    p.id AS profile_id,
    p.display_name AS profile_display_name,
    p.avatar_url AS profile_avatar_url,
    p.username AS profile_username
   FROM event_participants ep
     JOIN events e ON e.id = ep.event_id
     LEFT JOIN profiles p ON p.id = ep.user_id
  WHERE e.status = 'published'::event_status AND (ep.status = ANY (ARRAY['attending'::event_attendance_status, 'registered'::event_attendance_status, 'ticketed'::event_attendance_status, 'attended'::event_attendance_status])) AND (COALESCE(ep.profile_visibility, p.attendance_visibility, 'public'::text) = 'public'::text OR COALESCE(ep.profile_visibility, p.attendance_visibility, 'public'::text) = 'connections'::text AND auth.uid() IS NOT NULL AND (EXISTS ( SELECT 1
           FROM user_connections uc
          WHERE uc.user_id = auth.uid() AND uc.connected_user_id = ep.user_id)));
```

Note: After PR #74 (`20261204100000`), `public.public_event_attendees` also enforces bidirectional `profile_blocks` filtering and restricts grants to `SELECT` for `anon, authenticated`.

### 3.6 Functions and Routine Permissions

| Function | Signature | Security | Search Path | Current Prod Execute Grants |
| --- | --- | --- | --- | --- |
| `public.create_default_notification_preferences` | `(none)` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.create_my_notification` | `p_type text, p_category text, p_title text, p_message text, p_action_url text, p_action_label text, p_event_id uuid, p_campaign_id uuid, p_metadata jsonb, p_delivery_channel text, p_dedupe_key text, p_priority text` | SECURITY DEFINER | `search_path=public` | `anon, authenticated, service_role` |
| `public.create_notification_for_user` | `p_user_id uuid, p_type text, p_category text, p_title text, p_message text, p_action_url text, p_action_label text, p_event_id uuid, p_campaign_id uuid, p_metadata jsonb, p_dedupe_key text, p_priority text` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.disconnect_contact_discovery` | `(none)` | SECURITY DEFINER | `search_path=public` | `authenticated, service_role` |
| `public.dispatch_profile_update_notification` | `p_user_id uuid, p_profile_id uuid, p_profile_name text, p_type text, p_title text, p_message text, p_action_url text, p_event_id uuid, p_campaign_id uuid, p_dedupe_key text, p_delivery_mode text, p_metadata jsonb` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.expire_old_notifications` | `(none)` | SECURITY DEFINER | `search_path=public` | `anon, authenticated, service_role` |
| `public.get_campaign_analytics` | `campaign_uuid uuid` | SECURITY DEFINER | `search_path=public, pg_temp` | `PUBLIC, anon, authenticated, service_role` |
| `public.get_campaign_recent_activity` | `campaign_uuid uuid, activity_limit integer` | SECURITY DEFINER | `search_path=public, pg_temp` | `PUBLIC, anon, authenticated, service_role` |
| `public.get_friend_attending_notification_recipients` | `p_event_id uuid` | SECURITY DEFINER | `search_path=public` | `authenticated, service_role` |
| `public.get_my_notification_preferences` | `(none)` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.get_my_notifications` | `p_category text, p_limit integer` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.get_social_attendance_for_events` | `p_event_ids uuid[]` | SECURITY DEFINER | `search_path=public` | `authenticated, service_role` |
| `public.get_unread_notification_count` | `(none)` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.handle_new_user` | `(none)` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.increment_campaign_download` | `campaign_uuid uuid` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.increment_campaign_generation` | `campaign_uuid uuid` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.increment_campaign_metric` | `campaign_id uuid, metric_name text` | SECURITY DEFINER | `mutable (default)` | `PUBLIC, anon, authenticated, service_role` |
| `public.increment_campaign_views` | `campaign_uuid uuid` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.is_platform_admin` | `(none)` | SECURITY DEFINER | `search_path=public` | `anon, authenticated, service_role` |
| `public.mark_all_notifications_read` | `(none)` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.mark_notification_read` | `p_notification_id uuid` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.match_user_contacts` | `p_hmac_hashes text[]` | SECURITY DEFINER | `search_path=public` | `authenticated, service_role` |
| `public.notify_profile_subscribers_of_attendance` | `(none)` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.notify_profile_subscribers_of_campaign` | `(none)` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.notify_profile_subscribers_of_event` | `(none)` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.process_smart_notification` | `p_user_id uuid, p_type text, p_category text, p_title text, p_message text, p_action_url text, p_action_label text, p_event_id uuid, p_campaign_id uuid, p_metadata jsonb, p_dedupe_key text, p_priority text` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.promote_scheduled_notifications` | `(none)` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.record_banner_interaction` | `p_banner_id uuid, p_interaction_type text, p_placement text, p_audience_segment text` | SECURITY DEFINER | `search_path=public` | `anon, authenticated, service_role` |
| `public.record_featured_event_metric` | `p_featured_event_id uuid, p_metric text` | SECURITY DEFINER | `search_path=public` | `anon, authenticated, service_role` |
| `public.record_notification_event` | `p_event_type text, p_event_id uuid, p_campaign_id uuid, p_metadata jsonb, p_dedupe_key text` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.rls_auto_enable` | `(none)` | SECURITY DEFINER | `search_path=pg_catalog` | `PUBLIC, anon, authenticated, service_role` |
| `public.set_notification_updated_at` | `(none)` | SECURITY INVOKER | `mutable (default)` | `PUBLIC, anon, authenticated, service_role` |
| `public.track_campaign_event` | `campaign_uuid uuid, visitor_uuid text, event_name text, traffic_source text, share_network text, event_metadata jsonb` | SECURITY DEFINER | `search_path=public, pg_temp` | `PUBLIC, anon, authenticated, service_role` |
| `public.track_campaign_event` | `p_campaign_id uuid, p_event_type text, p_visitor_id text, p_metadata jsonb` | SECURITY DEFINER | `search_path=public` | `anon, authenticated, service_role` |
| `public.update_campaign_participant_count` | `(none)` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.update_event_participant_count` | `(none)` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.update_notification_preferences` | `p_event_reminders boolean, p_new_events boolean, p_trending_events boolean, p_campaign_activity boolean, p_campaign_milestones boolean, p_recommendations boolean, p_campaign_insights boolean, p_push_enabled boolean, p_email_enabled boolean, p_smart_notifications boolean, p_quiet_hours_enabled boolean, p_quiet_hours_start time without time zone, p_quiet_hours_end time without time zone` | SECURITY DEFINER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |
| `public.update_updated_at` | `(none)` | SECURITY INVOKER | `search_path=public` | `PUBLIC, anon, authenticated, service_role` |

Note: PR #74 updates routine privileges so `create_notification_for_user`, `process_smart_notification`, and `promote_scheduled_notifications` allow `EXECUTE` only for `service_role`, `dispatch_profile_update_notification` and `extract_notification_id_from_payload` revoke `EXECUTE` from all API roles, and `increment_campaign_metric` pins `SET search_path = public`.

### 3.7 Triggers

| Schema.Table | Trigger | Definition |
| --- | --- | --- |
| `auth.users` | `on_auth_user_created` | `CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user()` |
| `auth.users` | `on_auth_user_created_notification_preferences` | `CREATE TRIGGER on_auth_user_created_notification_preferences AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION create_default_notification_preferences()` |
| `public.campaign_templates` | `templates_updated_at` | `CREATE TRIGGER templates_updated_at BEFORE UPDATE ON campaign_templates FOR EACH ROW EXECUTE FUNCTION update_updated_at()` |
| `public.campaigns` | `campaigns_updated_at` | `CREATE TRIGGER campaigns_updated_at BEFORE UPDATE ON campaigns FOR EACH ROW EXECUTE FUNCTION update_updated_at()` |
| `public.campaigns` | `trg_notify_profile_subscribers_campaign` | `CREATE TRIGGER trg_notify_profile_subscribers_campaign AFTER INSERT OR UPDATE OF status ON campaigns FOR EACH ROW EXECUTE FUNCTION notify_profile_subscribers_of_campaign()` |
| `public.event_participants` | `campaign_participant_count_trigger` | `CREATE TRIGGER campaign_participant_count_trigger AFTER INSERT OR DELETE ON event_participants FOR EACH ROW EXECUTE FUNCTION update_campaign_participant_count()` |
| `public.event_participants` | `event_participant_count_trigger` | `CREATE TRIGGER event_participant_count_trigger AFTER INSERT OR DELETE ON event_participants FOR EACH ROW EXECUTE FUNCTION update_event_participant_count()` |
| `public.event_participants` | `trg_notify_profile_subscribers_attendance` | `CREATE TRIGGER trg_notify_profile_subscribers_attendance AFTER INSERT OR UPDATE OF status, profile_visibility ON event_participants FOR EACH ROW EXECUTE FUNCTION notify_profile_subscribers_of_attendance()` |
| `public.events` | `events_updated_at` | `CREATE TRIGGER events_updated_at BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION update_updated_at()` |
| `public.events` | `trg_notify_profile_subscribers_event` | `CREATE TRIGGER trg_notify_profile_subscribers_event AFTER INSERT OR UPDATE OF status, title, start_at, end_at, city, state, venue_name, online_url, participation_config, participation_model ON events FOR EACH ROW EXECUTE FUNCTION notify_profile_subscribers_of_event()` |
| `public.notification_preferences` | `notification_preferences_updated_at` | `CREATE TRIGGER notification_preferences_updated_at BEFORE UPDATE ON notification_preferences FOR EACH ROW EXECUTE FUNCTION set_notification_updated_at()` |
| `public.notification_templates` | `notification_templates_updated_at` | `CREATE TRIGGER notification_templates_updated_at BEFORE UPDATE ON notification_templates FOR EACH ROW EXECUTE FUNCTION set_notification_updated_at()` |
| `public.profiles` | `profiles_updated_at` | `CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at()` |
| `public.push_subscriptions` | `push_subscriptions_updated_at` | `CREATE TRIGGER push_subscriptions_updated_at BEFORE UPDATE ON push_subscriptions FOR EACH ROW EXECUTE FUNCTION set_notification_updated_at()` |

### 3.8 RLS Policies (`public` and `storage`)

| Schema.Table | Policy | Command | Roles |
| --- | --- | --- | --- |
| `public.abandoned_actions` | `Users can delete their own abandoned actions` | `DELETE` | `authenticated` |
| `public.abandoned_actions` | `Users can insert their own abandoned actions` | `INSERT` | `authenticated` |
| `public.abandoned_actions` | `Users can update their own abandoned actions` | `UPDATE` | `authenticated` |
| `public.abandoned_actions` | `Users can view their own abandoned actions` | `SELECT` | `authenticated` |
| `public.admin_audit_logs` | `Platform admins can insert audit logs` | `INSERT` | `authenticated` |
| `public.admin_audit_logs` | `Platform admins can view audit logs` | `SELECT` | `authenticated` |
| `public.admin_notification_settings` | `Platform admins can manage notification settings` | `ALL` | `authenticated` |
| `public.analytics_events` | `Anyone can record analytics` | `INSERT` | `public` |
| `public.analytics_events` | `Creators can view their analytics` | `SELECT` | `authenticated` |
| `public.banner_analytics` | `Anyone can record analytics for published active banners` | `INSERT` | `anon, authenticated` |
| `public.banner_analytics` | `Platform admins can view banner analytics` | `SELECT` | `authenticated` |
| `public.campaign_analytics` | `Anyone can record campaign analytics` | `INSERT` | `anon, authenticated` |
| `public.campaign_templates` | `Campaign creators can create templates` | `INSERT` | `authenticated` |
| `public.campaign_templates` | `Campaign creators can delete templates` | `DELETE` | `authenticated` |
| `public.campaign_templates` | `Campaign creators can update templates` | `UPDATE` | `authenticated` |
| `public.campaign_templates` | `Published campaign templates are publicly readable` | `SELECT` | `public` |
| `public.campaigns` | `Campaign creators can update their profile visibility` | `UPDATE` | `authenticated` |
| `public.campaigns` | `Creators can delete campaigns` | `DELETE` | `authenticated` |
| `public.campaigns` | `Creators can update campaigns` | `UPDATE` | `authenticated` |
| `public.campaigns` | `Published campaigns are publicly readable` | `SELECT` | `public` |
| `public.campaigns` | `Users can create campaigns` | `INSERT` | `authenticated` |
| `public.categories` | `Anyone can view categories` | `SELECT` | `public` |
| `public.event_categories` | `Categories are publicly readable` | `SELECT` | `public` |
| `public.event_organizers` | `Event owners can manage event organizers` | `ALL` | `authenticated` |
| `public.event_organizers` | `Public can view event organizers` | `SELECT` | `public` |
| `public.event_participants` | `Authenticated users can participate in events` | `INSERT` | `authenticated` |
| `public.event_participants` | `Guests can participate in free published events` | `INSERT` | `anon` |
| `public.event_participants` | `Users and event organizers can view participation records` | `SELECT` | `authenticated` |
| `public.event_participants` | `Users and organizers can delete event participation` | `DELETE` | `authenticated` |
| `public.event_participants` | `Users and organizers can update event participation` | `UPDATE` | `authenticated` |
| `public.events` | `Creators can delete their events` | `DELETE` | `authenticated` |
| `public.events` | `Creators can update their events` | `UPDATE` | `authenticated` |
| `public.events` | `Public can view published events` | `SELECT` | `anon, authenticated` |
| `public.events` | `Published events are publicly readable` | `SELECT` | `public` |
| `public.events` | `Users can create events` | `INSERT` | `authenticated` |
| `public.featured_events` | `Platform admins can manage featured events` | `ALL` | `authenticated` |
| `public.featured_events` | `Public can view active featured events` | `SELECT` | `anon, authenticated` |
| `public.notification_events` | `Users can view own notification events` | `SELECT` | `authenticated` |
| `public.notification_preferences` | `Users can insert own notification preferences` | `INSERT` | `authenticated` |
| `public.notification_preferences` | `Users can update own notification preferences` | `UPDATE` | `authenticated` |
| `public.notification_preferences` | `Users can view own notification preferences` | `SELECT` | `authenticated` |
| `public.notification_templates` | `Anyone can view active notification templates` | `SELECT` | `anon, authenticated` |
| `public.notification_templates` | `Authenticated users can view active notification templates` | `SELECT` | `authenticated` |
| `public.notification_templates` | `Platform admins can manage notification templates` | `ALL` | `authenticated` |
| `public.notifications` | `Users can update own notifications` | `UPDATE` | `authenticated` |
| `public.notifications` | `Users can update their notifications` | `UPDATE` | `authenticated` |
| `public.notifications` | `Users can view own notifications` | `SELECT` | `authenticated` |
| `public.notifications` | `Users can view their notifications` | `SELECT` | `authenticated` |
| `public.profile_blocks` | `Users can block profiles` | `INSERT` | `authenticated` |
| `public.profile_blocks` | `Users can unblock profiles` | `DELETE` | `authenticated` |
| `public.profile_blocks` | `Users can view their own profile blocks` | `SELECT` | `authenticated` |
| `public.profile_notification_subscriptions` | `Users can subscribe to profiles` | `INSERT` | `authenticated` |
| `public.profile_notification_subscriptions` | `Users can unsubscribe from profiles` | `DELETE` | `authenticated` |
| `public.profile_notification_subscriptions` | `Users can update their profile subscriptions` | `UPDATE` | `authenticated` |
| `public.profile_notification_subscriptions` | `Users can view their own profile subscriptions` | `SELECT` | `authenticated` |
| `public.profiles` | `Profiles are publicly readable` | `SELECT` | `public` |
| `public.profiles` | `Users can create their own profile` | `INSERT` | `authenticated` |
| `public.profiles` | `Users can update their own profile` | `UPDATE` | `authenticated` |
| `public.promotional_banners` | `Platform admins can manage promotional banners` | `ALL` | `authenticated` |
| `public.promotional_banners` | `Public can view published active banners` | `SELECT` | `anon, authenticated` |
| `public.push_subscriptions` | `Users can delete own push subscriptions` | `DELETE` | `authenticated` |
| `public.push_subscriptions` | `Users can insert own push subscriptions` | `INSERT` | `authenticated` |
| `public.push_subscriptions` | `Users can update own push subscriptions` | `UPDATE` | `authenticated` |
| `public.push_subscriptions` | `Users can view own push subscriptions` | `SELECT` | `authenticated` |
| `public.reports` | `Anyone can submit reports` | `INSERT` | `public` |
| `public.reports` | `Users can submit profile reports` | `INSERT` | `authenticated` |
| `public.reports` | `Users can view their reports` | `SELECT` | `authenticated` |
| `public.saved_campaigns` | `Users can delete their own saved campaigns` | `DELETE` | `authenticated` |
| `public.saved_campaigns` | `Users can insert their own saved campaigns` | `INSERT` | `authenticated` |
| `public.saved_campaigns` | `Users can view their own saved campaigns` | `SELECT` | `authenticated` |
| `public.saved_events` | `Users can remove saved events` | `DELETE` | `authenticated` |
| `public.saved_events` | `Users can save events` | `INSERT` | `authenticated` |
| `public.saved_events` | `Users can view their saved events` | `SELECT` | `authenticated` |
| `public.user_connections` | `Users can manage own connections` | `ALL` | `authenticated` |
| `public.user_contact_identifiers` | `Users can manage own contact identifiers` | `ALL` | `authenticated` |
| `storage.objects` | `Allow authenticated updates to avatars` | `UPDATE` | `authenticated` |
| `storage.objects` | `Allow authenticated updates to event-covers` | `UPDATE` | `authenticated` |
| `storage.objects` | `Allow authenticated uploads to avatars` | `INSERT` | `authenticated` |
| `storage.objects` | `Allow authenticated uploads to event-covers` | `INSERT` | `authenticated` |
| `storage.objects` | `Allow public select on avatars` | `SELECT` | `public` |
| `storage.objects` | `Allow public select on event-covers` | `SELECT` | `public` |
| `storage.objects` | `Public can view avatars` | `SELECT` | `public` |
| `storage.objects` | `Public can view campaign assets` | `SELECT` | `public` |
| `storage.objects` | `Public can view event covers` | `SELECT` | `public` |
| `storage.objects` | `Users can delete avatars` | `DELETE` | `authenticated` |
| `storage.objects` | `Users can delete campaign assets` | `DELETE` | `authenticated` |
| `storage.objects` | `Users can delete event covers` | `DELETE` | `authenticated` |
| `storage.objects` | `Users can update avatars` | `UPDATE` | `authenticated` |
| `storage.objects` | `Users can update campaign assets` | `UPDATE` | `authenticated` |
| `storage.objects` | `Users can update event covers` | `UPDATE` | `authenticated` |
| `storage.objects` | `Users can upload avatars` | `INSERT` | `authenticated` |
| `storage.objects` | `Users can upload campaign assets` | `INSERT` | `authenticated` |
| `storage.objects` | `Users can upload event covers` | `INSERT` | `authenticated` |

### 3.9 Storage Buckets and Realtime Publications

Storage buckets:

- `avatars` (public: `True`)
- `campaign-assets` (public: `True`)
- `event-covers` (public: `True`)

Realtime publications:

- `supabase_realtime`: `public.notifications`

## 4. Production vs Staging Compatibility Audit

### 4.1 Migration History Drift

- Production has 22 recorded versions (`20260922202204` through `20261202000238`).
- Staging has 19 recorded versions (`20260929041450` through `20261203110302`) and stopped receiving repository migrations after October 2026.
- Only 5 versions share the same version ID between production and staging (`20261005195800`, `20261006171600`, `20261006171700`, `20261008154000`, `20261014020000`).

### 4.2 Structural Differences (Production vs Staging)

- **Missing tables in staging (11)**: `abandoned_actions`, `admin_audit_logs`, `admin_notification_settings`, `banner_analytics`, `contact_sync_attempts`, `featured_events`, `profile_blocks`, `profile_notification_subscriptions`, `promotional_banners`, `user_connections`, `user_contact_identifiers`.
- **Missing columns on shared tables in staging (18)**: `notification_preferences.abandoned_reminders_enabled`, `notification_preferences.max_daily_notifications`, `notification_preferences.social_notifications_enabled`, `notification_preferences.timezone`, `notifications.delivery_error`, `notifications.dismissed_at`, `notifications.image_alt`, `notifications.image_url`, `notifications.presentation_format`, `notifications.retry_count`, `notifications.why_recommended`, `profiles.allow_contact_discovery`, `profiles.allow_social_notifications`, `profiles.allow_social_recommendations`, `profiles.attendance_visibility`, `profiles.contact_discovery_consented_at`, `profiles.is_platform_admin`, `reports.profile_id`.
- **Missing or mismatched constraints in staging**: `campaigns.profile_visibility` and `event_participants.profile_visibility` were added via staging ad-hoc migration `20261203110302` without `CHECK` constraints, and `event_organizers.created_at` / `saved_campaigns.created_at` default to `now()` instead of `timezone('utc'::text, now())`.
- **Missing functions in staging (13)** and outdated definitions/signatures (`create_notification_for_user`, `process_smart_notification`, `get_my_notifications` argument order `(p_limit, p_category)` vs `(p_category, p_limit)`, `get_unread_notification_count` return type `bigint` vs `integer`).
- **Missing triggers in staging (4)**: `on_auth_user_created_notification_preferences` on `auth.users`, plus the 3 `trg_notify_profile_subscribers_*` triggers.
- **Outdated `public_event_attendees` view in staging**: lacks `profile_id`, `attendance_visibility`, `user_connections`, and `profile_blocks` filters.
- **Missing `supabase_realtime` publication for `public.notifications` in staging**.

Because of this drift, staging cannot validate production migrations until staging is either reset/rebuilt from the reorganized `supabase/migrations/` directory or brought forward with `supabase migration repair` + reconciling DDL.

### 4.3 Production Compatibility with Reorganized Migrations

Every one of the 22 versions already in production `supabase_migrations.schema_migrations` (`20260922202204` through `20261202000238`) matches a versioned file in `supabase/migrations/`. Therefore, `supabase db push` against production will skip all 22 applied migrations and execute only the two new pending migrations:

1. `20261202100000_fix_profile_controls_and_social_visibility.sql`
2. `20261204100000_harden_profile_notification_dispatch_and_blocking.sql`

## 5. Safe Production Migration Sequence and Rollback Plan

### 5.1 Pre-Flight Checklist

1. Merge **PR #74** (`fix/profile-notification-security-blocking` -> `main`) first, after CI (`supabase start && supabase db reset --local --no-seed && supabase db lint --local --fail-on error`) passes.
2. Note on `.github/workflows/db-migration-deploy.yml`: pushing to `main` (i.e. merging PR #74) automatically triggers the `Deploy Database Migrations` workflow against the `production` GitHub Environment. Coordinate merging **PR #73** (`main` -> `prod`) immediately with that migration deployment (or approve the `production` environment gate simultaneously with merging PR #73) so the live Vercel production deployment receives the `createServiceClient()` code at the same time `20261204100000` revokes `authenticated` execute permissions on `create_notification_for_user`.
3. Confirm `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_SUPABASE_URL` are configured in Vercel production (and any worker/cron environment) because `src/lib/notifications/engine.ts` now uses `createServiceClient()` exclusively.
4. Take a logical schema + data backup / point-in-time recovery checkpoint in Supabase Dashboard before applying migrations to production (`gmkdagcxnxrfaxetqjpc`).
5. Verify pending migrations with a dry run:

```bash
supabase link --project-ref gmkdagcxnxrfaxetqjpc
supabase migration list --linked
supabase db push --linked --dry-run
```

Expected pending list: `20261202100000` and `20261204100000` only.

### 5.2 Execution Sequence

1. **Apply pending database migrations to production** (both are additive/idempotent function, view, index, policy, and grant updates wrapped in `BEGIN; ... COMMIT;`):

```bash
supabase db push --linked
```

2. **Verify database state on production**:

```sql
-- Confirm both migrations are recorded
SELECT version, name FROM supabase_migrations.schema_migrations
WHERE version >= '20261202000000' ORDER BY version;

-- Confirm indexes from 20261202100000 exist
SELECT indexname FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN ('idx_profile_notification_subscriptions_profile_enabled', 'idx_profile_blocks_blocked_blocker');

-- Confirm bidirectional block logic is active in public_event_attendees
SELECT pg_get_viewdef('public.public_event_attendees'::regclass, true);

-- Confirm RPC privileges
SELECT
  has_function_privilege('anon', 'public.create_notification_for_user(uuid,text,text,text,text,text,text,uuid,uuid,jsonb,text,text)', 'EXECUTE') AS anon_create_notif,
  has_function_privilege('authenticated', 'public.create_notification_for_user(uuid,text,text,text,text,text,text,uuid,uuid,jsonb,text,text)', 'EXECUTE') AS auth_create_notif,
  has_function_privilege('service_role', 'public.create_notification_for_user(uuid,text,text,text,text,text,text,uuid,uuid,jsonb,text,text)', 'EXECUTE') AS svc_create_notif,
  has_function_privilege('authenticated', 'public.promote_scheduled_notifications()', 'EXECUTE') AS auth_promote,
  has_function_privilege('service_role', 'public.promote_scheduled_notifications()', 'EXECUTE') AS svc_promote;
```

3. **Merge PR #73** (`main` -> `prod`) once Vercel preview checks on the updated PR #73 commit pass, triggering the production frontend/server deployment that uses `createServiceClient()`.
4. **Smoke-test production**:
   - RSVP / cancel attendance (verifies `registration_receipt` and `friend_attending` via service role).
   - Generate/download/share a campaign DP (verifies `track_campaign_event` succeeds without UUID cast errors and creates creator notifications).
   - Verify blocked users do not see each other on `public_event_attendees` in either direction.
5. **Reconcile staging (`azwavohmzsdfetsuzaju`)**:
   - Recommended: Provision a clean staging database or reset staging (`supabase link --project-ref azwavohmzsdfetsuzaju`), apply all migrations from `supabase/migrations/` cleanly, and seed test data so staging matches production 1:1.

### 5.3 Rollback Plan

If an unexpected regression occurs after applying `20261202100000` and `20261204100000` (before or after merging PR #73):

1. **Application rollback**: Revert PR #73 merge on `prod` (or redeploy previous Vercel production deployment). Note: If `20261204100000` remains applied while an older app build is active, server-side `dispatchSmartNotification` calls that used the cookie client instead of `service_role` will fail `EXECUTE` on `create_notification_for_user`; therefore, if rolling back the app, also execute the targeted DB rollback below (or restore PITR).
2. **Targeted SQL rollback (non-destructive)**:

```sql
BEGIN;

-- 1. Restore previous EXECUTE grants if rolling back the application to pre-PR #74
GRANT EXECUTE ON FUNCTION public.create_notification_for_user(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, JSONB, TEXT, TEXT
) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.process_smart_notification(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, JSONB, TEXT, TEXT
) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_scheduled_notifications()
  TO authenticated, service_role;

-- 2. Restore previous public_event_attendees definition (pre-20261202100000)
CREATE OR REPLACE VIEW public.public_event_attendees AS
SELECT
  ep.id, ep.event_id, ep.user_id, ep.name, ep.status, ep.participation_type, ep.created_at,
  p.id AS profile_id, p.display_name AS profile_display_name, p.avatar_url AS profile_avatar_url, p.username AS profile_username
FROM public.event_participants ep
JOIN public.events e ON e.id = ep.event_id
LEFT JOIN public.profiles p ON p.id = ep.user_id
WHERE e.status = 'published'
  AND ep.status IN ('attending', 'registered', 'ticketed', 'attended')
  AND (
    COALESCE(ep.profile_visibility, p.attendance_visibility, 'public') = 'public'
    OR (
      COALESCE(ep.profile_visibility, p.attendance_visibility, 'public') = 'connections'
      AND auth.uid() IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.user_connections uc
        WHERE uc.user_id = auth.uid() AND uc.connected_user_id = ep.user_id
      )
    )
  );
GRANT SELECT ON public.public_event_attendees TO anon, authenticated;

-- 3. Remove migration records only if rolling back migrations completely
DELETE FROM supabase_migrations.schema_migrations
WHERE version IN ('20261202100000', '20261204100000');

COMMIT;
```

3. **Full recovery**: If data or function definitions must be restored identically to pre-rollout state, restore from the Supabase pre-migration PITR checkpoint taken in Step 5.1.

---

## 6. CI/CD Migration Operations & History Repair Log

### 6.1 Pinned Supabase CLI Version

- Both `.github/workflows/db-migration-ci.yml` and `.github/workflows/db-migration-deploy.yml` pin `supabase/setup-cli@v1` to `version: 3.8.0` instead of `version: latest`.
- Pinning eliminates unauthenticated GitHub release API lookups that caused rate-limit failures on `version: latest`, and keeps CI aligned with v3.x `--remote` flag support in `db-migration-deploy.yml`.
- Local `package.json` uses `supabase` `^2.118.0`, which uses `--linked` rather than `--remote`. Before bumping the pinned CI version, verify flag compatibility in a PR so `db-migration-ci.yml` runs cleanly and confirm `db push` flags in `db-migration-deploy.yml`.

### 6.2 Strict CI-Only Production Rollout Policy

- Never apply migration SQL manually to production (via SQL Editor or local `supabase db push`) outside `.github/workflows/db-migration-deploy.yml`.
- Applying SQL out-of-band creates mismatched timestamps in `supabase_migrations.schema_migrations` and blocks subsequent automated deployments.
- When `db-migration-deploy.yml` fails due to a transient error (API rate limits, network blips, or runner timeouts), re-run the failed workflow once the cause clears rather than applying the migration manually.
- If history drift ever occurs, always fetch and diff the remote migration SQL against the repository files before running `supabase migration repair`. Never mark unverified remote migrations as `reverted`.

### 6.3 December 2026 Migration History Repair

- **Trigger**: PR #80 deploy run `50812178860` (`2026-12-21`) failed while resolving `version: latest` due to a GitHub release API rate limit.
- **Drift**: Two migrations were then applied manually on `2026-12-21` under generated timestamps `20261221223617` and `20261221223631`, while git tracked `20261221031500_event_card_image_assets.sql` and `20261221103000_event_cover_dimensions.sql`.
- **Impact**: PR #91 deploy run `51737588026` (`2026-12-25`) failed with `Remote migration versions not found in local migrations directory` for `20261221223617` and `20261221223631`, blocking `20261224120000_admin_dashboard_summary_rpc.sql`.
- **Resolution**: Verified the remote SQL matched both git migration files (differing only by a trailing serializer semicolon), repaired `supabase_migrations.schema_migrations` (`reverted` for `20261221223617` and `20261221223631`; `applied` for `20261221031500` and `20261221103000`), and re-ran run `51737588026`. The re-run succeeded, applied `20261224120000_admin_dashboard_summary_rpc.sql`, and restored 28/28 migration parity.
