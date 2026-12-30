BEGIN;

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role public.organizer_role NOT NULL,
  permission text NOT NULL CHECK (btrim(permission) <> ''),
  scope text NOT NULL DEFAULT 'full'
    CHECK (scope IN ('full', 'limited', 'approve', 'ticket_holders_minimal')),
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY (role, permission)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_permission
  ON public.role_permissions (permission);

ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.role_permissions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.role_permissions TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can read role permissions"
  ON public.role_permissions;
CREATE POLICY "Authenticated users can read role permissions"
  ON public.role_permissions
  FOR SELECT
  TO authenticated
  USING (true);

INSERT INTO public.role_permissions (role, permission, scope, description)
VALUES
  ('owner', 'edit_event_settings', 'full', 'Edit full event settings including schedule, venue, refund policy, and cancellation'),
  ('owner', 'edit_event_settings_limited', 'limited', 'Edit non-financial and non-destructive event settings'),
  ('owner', 'configure_tickets', 'full', 'Configure ticket types, prices, quantities, and sale windows'),
  ('owner', 'view_financials', 'full', 'View sales, fees, refunds, proceeds, and settlement details'),
  ('owner', 'request_refund', 'full', 'Initiate an organizer-side refund request'),
  ('owner', 'approve_refund', 'approve', 'Approve or reject refund requests'),
  ('owner', 'view_participants', 'full', 'View the full event participant roster'),
  ('owner', 'view_ticket_holders_minimal', 'ticket_holders_minimal', 'View event ticket holder verification fields only'),
  ('owner', 'export_participants', 'full', 'Export event participant rosters via audit-logged server CSV'),
  ('owner', 'send_announcements', 'full', 'Send event-scoped announcements through the notification engine'),
  ('owner', 'moderate_campaigns', 'full', 'Moderate campaigns linked to the event'),
  ('owner', 'check_in_tickets', 'full', 'Verify and check in tickets for the event'),
  ('owner', 'manage_staff', 'full', 'Add, update role, and remove event staff'),

  ('organizer', 'edit_event_settings', 'full', 'Edit full event settings including schedule, venue, refund policy, and cancellation'),
  ('organizer', 'edit_event_settings_limited', 'limited', 'Edit non-financial and non-destructive event settings'),
  ('organizer', 'configure_tickets', 'full', 'Configure ticket types, prices, quantities, and sale windows'),
  ('organizer', 'approve_refund', 'approve', 'Approve or reject refund requests'),
  ('organizer', 'view_participants', 'full', 'View the full event participant roster'),
  ('organizer', 'view_ticket_holders_minimal', 'ticket_holders_minimal', 'View event ticket holder verification fields only'),
  ('organizer', 'export_participants', 'full', 'Export event participant rosters via audit-logged server CSV'),
  ('organizer', 'send_announcements', 'full', 'Send event-scoped announcements through the notification engine'),
  ('organizer', 'moderate_campaigns', 'full', 'Moderate campaigns linked to the event'),
  ('organizer', 'check_in_tickets', 'full', 'Verify and check in tickets for the event'),

  ('manager', 'edit_event_settings_limited', 'limited', 'Edit non-financial and non-destructive event settings'),
  ('manager', 'view_participants', 'full', 'View the full event participant roster'),
  ('manager', 'view_ticket_holders_minimal', 'ticket_holders_minimal', 'View event ticket holder verification fields only'),
  ('manager', 'send_announcements', 'full', 'Send event-scoped announcements through the notification engine'),
  ('manager', 'moderate_campaigns', 'full', 'Moderate campaigns linked to the event'),
  ('manager', 'check_in_tickets', 'full', 'Verify and check in tickets for the event'),

  ('moderator', 'view_participants', 'full', 'View the full event participant roster'),
  ('moderator', 'view_ticket_holders_minimal', 'ticket_holders_minimal', 'View event ticket holder verification fields only'),
  ('moderator', 'moderate_campaigns', 'full', 'Moderate campaigns linked to the event'),

  ('check_in', 'view_ticket_holders_minimal', 'ticket_holders_minimal', 'View event ticket holder verification fields only'),
  ('check_in', 'check_in_tickets', 'full', 'Verify and check in tickets for the event')
ON CONFLICT (role, permission) DO UPDATE
SET scope = EXCLUDED.scope,
    description = EXCLUDED.description;

CREATE OR REPLACE FUNCTION public.has_event_permission(
  p_event_id uuid,
  p_permission text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_creator_id uuid;
BEGIN
  IF v_uid IS NULL OR p_event_id IS NULL OR p_permission IS NULL OR btrim(p_permission) = '' THEN
    RETURN false;
  END IF;

  SELECT e.creator_id
    INTO v_creator_id
    FROM public.events e
   WHERE e.id = p_event_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_creator_id = v_uid THEN
    RETURN EXISTS (
      SELECT 1
      FROM public.role_permissions rp
      WHERE rp.role = 'owner'::public.organizer_role
        AND rp.permission = p_permission
    );
  END IF;

  IF public.is_platform_admin() THEN
    RETURN EXISTS (
      SELECT 1
      FROM public.role_permissions rp
      WHERE rp.permission = p_permission
    );
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.event_organizers eo
    JOIN public.role_permissions rp ON rp.role = eo.role
    WHERE eo.event_id = p_event_id
      AND eo.user_id = v_uid
      AND rp.permission = p_permission
  );
END;
$$;

REVOKE ALL ON FUNCTION public.has_event_permission(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_event_permission(uuid, text) TO authenticated, service_role;

COMMIT;
