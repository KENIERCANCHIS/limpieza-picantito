-- Guarde la foto para correcciones y publique el saldo legible en la misma transacción.
alter table public.stock_days add column if not exists draft_auto_published boolean not null default false;

create or replace function public.save_stock_upload(
  requested_day date, new_draft uuid, items jsonb, warning text,
  uploaded_at timestamptz, uploader uuid, automatic_items jsonb
) returns boolean language sql set search_path = '' as $$
  with saved as (
    insert into public.stock_days as previous (
      day, draft_id, draft_items, draft_warning, draft_uploaded_at, draft_uploaded_by,
      draft_auto_published, published_items, published_at, published_by
    ) values (
      requested_day, new_draft, items, warning, uploaded_at, uploader,
      automatic_items is not null, automatic_items,
      case when automatic_items is not null then now() end,
      case when automatic_items is not null then uploader end
    )
    on conflict (day) do update set
      draft_id = excluded.draft_id,
      draft_items = excluded.draft_items,
      draft_warning = excluded.draft_warning,
      draft_uploaded_at = excluded.draft_uploaded_at,
      draft_uploaded_by = excluded.draft_uploaded_by,
      draft_auto_published = excluded.draft_auto_published,
      published_items = coalesce(excluded.published_items, previous.published_items),
      published_at = coalesce(excluded.published_at, previous.published_at),
      published_by = case when excluded.draft_auto_published then excluded.published_by else previous.published_by end
    where previous.draft_uploaded_at is null or excluded.draft_uploaded_at >= previous.draft_uploaded_at
    returning 1
  )
  select exists(select 1 from saved);
$$;
revoke all on function public.save_stock_upload(date, uuid, jsonb, text, timestamptz, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_stock_upload(date, uuid, jsonb, text, timestamptz, uuid, jsonb) to service_role;
notify pgrst, 'reload schema';
