create table public.stock_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('mesero', 'cocina', 'encargado'))
);

-- One working draft and one independently published list for each service date.
-- This first version serves Picantito 2 exclusively.
create table public.stock_days (
  day date primary key,
  draft_id uuid,
  draft_items jsonb,
  draft_warning text,
  draft_uploaded_at timestamptz,
  draft_uploaded_by uuid,
  published_items jsonb,
  published_at timestamptz,
  published_by uuid
);

alter table public.stock_staff enable row level security;
alter table public.stock_days enable row level security;
revoke all on public.stock_staff, public.stock_days from anon, authenticated;
grant select on public.stock_staff to service_role;
grant select, insert, update on public.stock_days to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stock-fotos', 'stock-fotos', false, 5000000, array['image/jpeg']);

-- The draft ID is also the name of the private source photo. Concurrent reviewers
-- can only publish the version they opened, and each draft can be published once.
create function public.publish_stock(
  requested_day date, expected_draft uuid, items jsonb, reviewer uuid
) returns boolean language sql set search_path = '' as $$
  with published as (
    update public.stock_days
    set published_items = items, published_at = now(), published_by = reviewer,
        draft_id = null, draft_items = null, draft_warning = null
    where day = requested_day and draft_id = expected_draft
    returning 1
  )
  select exists(select 1 from published);
$$;
revoke all on function public.publish_stock(date, uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.publish_stock(date, uuid, jsonb, uuid) to service_role;

create function public.save_stock_draft(
  requested_day date, new_draft uuid, items jsonb, warning text,
  uploaded_at timestamptz, uploader uuid
) returns boolean language sql set search_path = '' as $$
  with saved as (
    insert into public.stock_days as previous (
      day, draft_id, draft_items, draft_warning, draft_uploaded_at, draft_uploaded_by
    ) values (requested_day, new_draft, items, warning, uploaded_at, uploader)
    on conflict (day) do update
      set draft_id = excluded.draft_id, draft_items = excluded.draft_items,
          draft_warning = excluded.draft_warning, draft_uploaded_at = excluded.draft_uploaded_at,
          draft_uploaded_by = excluded.draft_uploaded_by
      where excluded.draft_uploaded_at >= previous.draft_uploaded_at
    returning 1
  )
  select exists(select 1 from saved);
$$;
revoke all on function public.save_stock_draft(date, uuid, jsonb, text, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.save_stock_draft(date, uuid, jsonb, text, timestamptz, uuid) to service_role;
