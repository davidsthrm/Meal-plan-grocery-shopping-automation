-- A meal that is already planned is written again in one transaction, found by the review
-- of 29 November 2026: "Etwas dazu", taking a side off and "Anderes Gericht" deleted a
-- meal's recipes and foods, updated its row and then wrote them again in separate
-- requests. When the recipes could not be written (a hiccup of the database, or the second
-- of two people changing the meal at once, which `unique (plan_slot_id, position)`
-- refused), the app removed the meal itself: its main dish, its foods, its extra portions
-- and the link of its leftovers. Now the meal is written whole or stays as it was.
--
-- `slot` holds the row's columns the app writes (kind, label, leftovers_of_slot_id,
-- extra_servings), `items` the recipes and `foods` the foods, as the app builds them in
-- src/server/planning/week.ts. Foods that are not an array (null) are kept as they are: a
-- side added keeps the baguette. The row is updated first, which locks it: a second change
-- of the same meal at that moment waits for the first and then writes over it whole. Runs
-- with the caller's rights: row level security decides whose meals it may write. Additive,
-- but the app of the same branch calls it: apply it before that code goes live.
create function public.write_plan_slot(slot_id uuid, slot jsonb, items jsonb, foods jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  home uuid;
begin
  update public.plan_slot s
  set kind = (slot ->> 'kind')::public.slot_kind,
      label = slot ->> 'label',
      leftovers_of_slot_id = (slot ->> 'leftovers_of_slot_id')::uuid,
      extra_servings = (slot ->> 'extra_servings')::smallint
  where s.id = slot_id
  returning s.household_id into home;
  if home is null then
    raise exception 'meal not found';
  end if;

  delete from public.plan_slot_item where plan_slot_id = slot_id;
  insert into public.plan_slot_item
    (household_id, plan_slot_id, recipe_id, servings, position, planned_on, planned_at)
  select home, slot_id, i.recipe_id, i.servings, i.position, i.planned_on, i.planned_at
  from jsonb_to_recordset(items) as i (
    recipe_id uuid, servings integer, position integer, planned_on date, planned_at timestamptz
  );

  if jsonb_typeof(foods) = 'array' then
    delete from public.plan_slot_food where plan_slot_id = slot_id;
    insert into public.plan_slot_food
      (household_id, plan_slot_id, label, quantity, ingredient_id, shop_id, position, planned_on, planned_at)
    select home, slot_id, f.label, f.quantity, f.ingredient_id, f.shop_id, f.position, f.planned_on, f.planned_at
    from jsonb_to_recordset(foods) as f (
      label text, quantity integer, ingredient_id uuid, shop_id uuid, position integer,
      planned_on date, planned_at timestamptz
    );
  end if;
end;
$$;

revoke all on function public.write_plan_slot(uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.write_plan_slot(uuid, jsonb, jsonb, jsonb) to authenticated, service_role;
