# Role Access Migration Diff Report

- **Environment**: source and migration verification complete; local and production-copy database counts pending
- **Snapshot At**: 2026-12-31 UTC
- **Migration Versions**: `20261230090000`, `20261230090100`, `20261230090200`
- **Total Organizer Rows**: Pending live database verification
- **Rows With Shrunk V1 Dashboard Access**: Pending live database verification

## Seed Verification

The role seed contains exactly 34 rows:

| Role | Count |
| :-- | --: |
| `owner` | 13 |
| `organizer` | 10 |
| `manager` | 6 |
| `moderator` | 3 |
| `check_in` | 2 |

## Required Database Checks

```sql
SELECT eo.role::text AS role, count(*)::int AS row_count
FROM public.event_organizers eo
GROUP BY eo.role
ORDER BY eo.role;

SELECT count(*)::int AS creators_missing_organizer_row
FROM public.events e
LEFT JOIN public.event_organizers eo
  ON eo.event_id = e.id AND eo.user_id = e.creator_id
WHERE eo.id IS NULL;

SELECT count(*)::int AS creators_with_non_owner_role
FROM public.events e
JOIN public.event_organizers eo
  ON eo.event_id = e.id AND eo.user_id = e.creator_id
WHERE eo.role <> 'owner'::public.organizer_role;

SELECT rp.role::text AS role, count(*)::int AS permission_count
FROM public.role_permissions rp
GROUP BY rp.role
ORDER BY rp.role;

SELECT count(*)::int AS unmapped_organizer_rows
FROM public.event_organizers eo
WHERE NOT EXISTS (
  SELECT 1
  FROM public.role_permissions rp
  WHERE rp.role = eo.role
);
```

## Sign-off

- [ ] Clean database migration reset passed. Blocked: Docker and Podman are unavailable in the current environment.
- [ ] The isolated `check_in` enum migration passed before permission migrations.
- [ ] Exactly 34 role permission rows are present.
- [ ] Zero owner rows lose existing V1 capabilities.
- [ ] Production-copy migration verification passed.
- [ ] Protected participant states are rejected for direct authenticated writes.
