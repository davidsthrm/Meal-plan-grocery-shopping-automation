-- A recipe line keeps the name its recipe gives the product where that differs from the
-- catalog's (7 December 2026). The catalog had many ingredients that are one product under
-- two names ("Kapstachelbeeren" and "Physalis", "Fenchel" and "Fenchelknolle"); combined, the
-- recipe page and the shopping note would have shown the kept name instead of what the
-- recipe says. Null for every line that reads as the catalog's name.
--
-- Additive: the new column, `replace_recipe_lines` writing it too (a recipe saved in its form
-- keeps the name), and `merge_ingredient` for `npm run library:merge-ingredients`.
-- The app of the same branch reads and writes the column: apply this before that code goes live.

alter table public.recipe_ingredient
  add column name text check (name is null or length(btrim(name)) > 0);

comment on column public.recipe_ingredient.name is
  'The product as this recipe names it, where that differs from the catalog ingredient''s name. Shown on the recipe and the shopping note instead of it.';

create or replace function public.replace_recipe_lines(of_recipe uuid, lines jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  home uuid;
begin
  -- The recipe's row is locked, so that two changes of it at once come one after the other.
  select r.household_id into home from public.recipe r where r.id = of_recipe for update;
  if home is null then
    raise exception 'recipe not found';
  end if;
  delete from public.recipe_ingredient where recipe_id = of_recipe;
  insert into public.recipe_ingredient (
    id, household_id, recipe_id, position, ingredient_id, proposal_id, quantity, quantity_max,
    unit, is_approximate, is_optional, secondary_quantity, secondary_unit, secondary_scope,
    alternative_to, original_text, note, name
  )
  select
    l.id, home, of_recipe, l.position, l.ingredient_id, l.proposal_id, l.quantity,
    l.quantity_max, l.unit, l.is_approximate, l.is_optional, l.secondary_quantity,
    l.secondary_unit, l.secondary_scope, l.alternative_to, l.original_text, l.note, l.name
  from jsonb_populate_recordset(null::public.recipe_ingredient, lines) l;
end;
$$;

-- Merges one catalog ingredient into another of the same household, in one transaction:
-- everything that points at it points at the kept one, its recipe lines keep its name, and
-- it is deleted. The kept one takes the other names, Vorrat mark and weights the script
-- worked out (`mergedSynonyms`, `mergedGramsPer`). On a note that had a line of both, the
-- kept one's tick and note stay. For scripts only: no role of the app may call it.
create function public.merge_ingredient(
  keep uuid,
  merged uuid,
  synonyms text[],
  pantry boolean,
  grams jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  home uuid;
  old_name text;
begin
  select i.household_id into home from public.ingredient i where i.id = keep for update;
  select i.name into old_name from public.ingredient i
    where i.id = merged and i.household_id = home and i.id <> keep for update;
  if home is null or old_name is null then
    raise exception 'two ingredients of one household are needed';
  end if;

  update public.recipe_ingredient
    set ingredient_id = keep, name = coalesce(name, old_name)
    where ingredient_id = merged;
  update public.plan_slot_food set ingredient_id = keep where ingredient_id = merged;
  update public.receipt_line set ingredient_id = keep where ingredient_id = merged;
  update public.ingredient_proposal set same_as_ingredient_id = keep
    where same_as_ingredient_id = merged;
  update public.ingredient_proposal set resolved_ingredient_id = keep
    where resolved_ingredient_id = merged;
  update public.ingredient set whole_ingredient_id = case when id = keep then null else keep end
    where whole_ingredient_id = merged;

  -- Keys of shopping lines start with the ingredient: "<id>@main", "<id>@later@<shop>#Stück".
  update public.shopping_manual_entry
    set ingredient_id = keep
    where ingredient_id = merged;
  update public.shopping_manual_entry
    set carried_from_key = keep::text || substr(carried_from_key, length(merged::text) + 1)
    where household_id = home and carried_from_key like merged::text || '%';
  delete from public.shopping_line_state s
    where s.household_id = home and s.line_key like merged::text || '%'
      and exists (
        select 1 from public.shopping_line_state k
        where k.shopping_list_id = s.shopping_list_id
          and k.line_key = keep::text || substr(s.line_key, length(merged::text) + 1)
      );
  update public.shopping_line_state
    set line_key = keep::text || substr(line_key, length(merged::text) + 1)
    where household_id = home and line_key like merged::text || '%';
  delete from public.receipt_match s
    where s.household_id = home and s.line_key like merged::text || '%'
      and exists (
        select 1 from public.receipt_match k
        where k.receipt_line_id = s.receipt_line_id
          and k.shopping_list_id = s.shopping_list_id
          and k.line_key = keep::text || substr(s.line_key, length(merged::text) + 1)
      );
  update public.receipt_match
    set line_key = keep::text || substr(line_key, length(merged::text) + 1)
    where household_id = home and line_key like merged::text || '%';

  -- Where the shop was chosen for both, the times add up.
  update public.shop_item_history k
    set times = k.times + s.times, last_at = greatest(k.last_at, s.last_at)
    from public.shop_item_history s
    where k.household_id = home and s.household_id = home
      and k.item_key = keep::text and s.item_key = merged::text and k.choice = s.choice;
  delete from public.shop_item_history s
    where s.household_id = home and s.item_key = merged::text
      and exists (
        select 1 from public.shop_item_history k
        where k.household_id = home and k.item_key = keep::text and k.choice = s.choice
      );
  update public.shop_item_history set item_key = keep::text
    where household_id = home and item_key = merged::text;

  delete from public.ingredient where id = merged;
  update public.ingredient
    set synonyms = merge_ingredient.synonyms, is_pantry_staple = pantry, grams_per = grams
    where id = keep;
end;
$$;

revoke all on function public.merge_ingredient(uuid, uuid, text[], boolean, jsonb)
  from public, anon, authenticated;
grant execute on function public.merge_ingredient(uuid, uuid, text[], boolean, jsonb)
  to service_role;
