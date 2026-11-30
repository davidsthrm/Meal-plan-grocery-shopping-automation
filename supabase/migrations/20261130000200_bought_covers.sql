-- What a purchase covered: the plan's amount of a line when it was bought. What the plan
-- needs beyond it is still to buy, on the same note. A meal keeps when it was planned, so a
-- dinner that went from four persons to eight after Monday's errand kept its amounts on
-- Monday's ticked lines: "250 g Champignons" became "500 g", still ticked, and the other
-- 250 g stood on no note (review, 29 November 2026).
--
-- Additive: the app before this keeps working. Purchases stored before it have none and
-- cover their line as it stands, so nothing of the weeks gone by opens again. `planned`
-- stays what it is, the plan at the first departure from it.

alter table public.shopping_line_state
  -- {"quantity": 250, "unit": "g"}, both null for a line without an amount. Null where the
  -- line is not bought, or was bought before this was kept.
  add column if not exists covers jsonb
    check (covers is null or jsonb_typeof(covers) = 'object');

-- As in 20261019000700_shopping_deviations.sql, and a purchase keeps what it covers
-- (`decision -> 'covers'`, sent with every purchase from now on).
create or replace function public.decide_shopping_line(
  list_id uuid,
  decided_key text,
  decision jsonb,
  decided_at timestamptz
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner uuid;
  decided timestamptz := least(decided_at, now());
  what text := decision ->> 'kind';
  stored timestamptz;
  bought boolean;
  name text;
begin
  select household_id into owner from public.shopping_list where id = list_id;
  if owner is null then
    raise exception 'shopping list not found';
  end if;
  if what is null or what not in ('bought', 'open', 'removed', 'partial', 'moved') then
    raise exception 'unknown decision %', coalesce(what, 'null');
  end if;
  select checked_changed_at into stored
  from public.shopping_line_state
  where shopping_list_id = list_id and line_key = decided_key
  for update;
  if stored is not null and stored > decided then
    return 'older';
  end if;
  if stored is not null and stored = decided then
    return 'same';
  end if;
  bought := what in ('bought', 'partial');
  name := case when bought then nullif(btrim(decision ->> 'name'), '') end;
  insert into public.shopping_line_state as state (
    household_id, shopping_list_id, line_key, status, checked_at, checked_by,
    checked_changed_at, decided_by, bought_name, bought_quantity, bought_unit, substituted,
    remainder, removed_reason, planned, moved_shop_id, covers, updated_at
  )
  values (
    owner,
    list_id,
    decided_key,
    case what
      when 'bought' then 'bought'
      when 'partial' then 'partially_bought'
      when 'removed' then 'removed'
      when 'moved' then 'moved'
    end,
    case when bought then decided end,
    case when bought then auth.uid() end,
    decided,
    auth.uid(),
    name,
    case when bought then (decision ->> 'quantity')::numeric end,
    case when bought and decision ? 'quantity' then decision ->> 'unit' end,
    name is not null,
    case when what = 'partial' then decision ->> 'remainder' end,
    case when what = 'removed' then nullif(btrim(decision ->> 'reason'), '') end,
    case when what <> 'open' then decision -> 'planned' end,
    case when what = 'moved' then (decision ->> 'shop_id')::uuid end,
    case when bought and jsonb_typeof(decision -> 'covers') = 'object' then decision -> 'covers' end,
    now()
  )
  on conflict (shopping_list_id, line_key) do update
  set
    status = excluded.status,
    checked_at = excluded.checked_at,
    checked_by = excluded.checked_by,
    checked_changed_at = excluded.checked_changed_at,
    decided_by = excluded.decided_by,
    bought_name = excluded.bought_name,
    bought_quantity = excluded.bought_quantity,
    bought_unit = excluded.bought_unit,
    substituted = excluded.substituted,
    remainder = excluded.remainder,
    removed_reason = excluded.removed_reason,
    -- The plan as it stood at the first departure from it stays.
    planned = coalesce(state.planned, excluded.planned),
    moved_shop_id = excluded.moved_shop_id,
    -- What a purchase covers is the last purchase's.
    covers = excluded.covers,
    updated_at = excluded.updated_at;
  return 'applied';
end;
$$;

-- A tick of the app before decisions covers nothing it could say: its line as it stands.
create or replace function public.tick_shopping_line(
  list_id uuid,
  tick_key text,
  tick_checked boolean,
  ticked_at timestamptz
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner uuid;
  decided timestamptz := least(ticked_at, now());
begin
  select household_id into owner from public.shopping_list where id = list_id;
  if owner is null then
    raise exception 'shopping list not found';
  end if;
  insert into public.shopping_line_state as state (
    household_id, shopping_list_id, line_key, status, checked_at, checked_by,
    checked_changed_at, decided_by, updated_at
  )
  values (
    owner,
    list_id,
    tick_key,
    case when tick_checked then 'bought' end,
    case when tick_checked then decided end,
    case when tick_checked then auth.uid() end,
    decided,
    auth.uid(),
    now()
  )
  on conflict (shopping_list_id, line_key) do update
  set
    status = excluded.status,
    checked_at = excluded.checked_at,
    checked_by = excluded.checked_by,
    checked_changed_at = excluded.checked_changed_at,
    decided_by = excluded.decided_by,
    bought_name = null,
    bought_quantity = null,
    bought_unit = null,
    substituted = false,
    remainder = null,
    removed_reason = null,
    moved_shop_id = null,
    covers = null,
    updated_at = excluded.updated_at
  where state.checked_changed_at is null or state.checked_changed_at < excluded.checked_changed_at;
  return found;
end;
$$;
