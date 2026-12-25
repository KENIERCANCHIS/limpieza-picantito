-- Show tomorrow's published list when today has no publication.
create or replace function public.stock_public_today()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with service_day as (
    select (now() at time zone 'America/Lima')::date as day
  )
  select jsonb_build_object(
    'day', coalesce(stock.day, service_day.day),
    'published_at', stock.published_at,
    'published_items', case when stock.published_at is not null then (
      select coalesce(jsonb_agg(jsonb_build_object(
        'categoria', item->'categoria', 'producto', item->'producto',
        'estado', item->'estado', 'cantidad', item->'cantidad', 'unidad', item->'unidad'
      ) order by position), '[]'::jsonb)
      from jsonb_array_elements(stock.published_items) with ordinality as entries(item, position)
    ) end
  )
  from service_day
  left join lateral (
    select candidate.day, candidate.published_at, candidate.published_items
    from public.stock_days as candidate
    where candidate.day in (service_day.day, service_day.day + 1)
      and candidate.published_at is not null
    order by candidate.day
    limit 1
  ) as stock on true;
$$;
revoke all on function public.stock_public_today() from public, anon, authenticated;
grant execute on function public.stock_public_today() to anon, authenticated;
notify pgrst, 'reload schema';
