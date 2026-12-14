BEGIN;

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_full_name text;
  v_display_name text;
begin
  v_full_name := nullif(
    trim(
      coalesce(
        new.raw_user_meta_data ->> 'full_name',
        new.raw_user_meta_data ->> 'name',
        ''
      )
    ),
    ''
  );

  v_display_name := nullif(
    trim(
      coalesce(
        new.raw_user_meta_data ->> 'display_name',
        v_full_name,
        split_part(new.email, '@', 1),
        ''
      )
    ),
    ''
  );

  insert into public.profiles (
    id,
    full_name,
    display_name,
    avatar_url
  )
  values (
    new.id,
    v_full_name,
    v_display_name,
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do update
  set
    full_name = coalesce(nullif(trim(public.profiles.full_name), ''), excluded.full_name),
    display_name = coalesce(nullif(trim(public.profiles.display_name), ''), excluded.display_name),
    avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url);

  return new;
end;
$$;

UPDATE public.profiles p
SET
  full_name = COALESCE(
    NULLIF(trim(p.full_name), ''),
    NULLIF(trim(p.name), ''),
    NULLIF(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(u.raw_user_meta_data ->> 'name'), ''),
    NULLIF(trim(p.display_name), '')
  ),
  display_name = COALESCE(
    NULLIF(trim(p.display_name), ''),
    NULLIF(trim(u.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(trim(p.full_name), ''),
    NULLIF(trim(p.name), ''),
    NULLIF(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(u.raw_user_meta_data ->> 'name'), ''),
    NULLIF(split_part(u.email, '@', 1), '')
  )
FROM auth.users u
WHERE u.id = p.id
  AND (
    NULLIF(trim(p.full_name), '') IS NULL
    OR NULLIF(trim(p.display_name), '') IS NULL
  );

COMMIT;
