-- A recipe's ingredient lines are replaced in one transaction, found by the review of 29
-- November 2026: "Ändern" on a recipe deleted its lines first and wrote the new ones in a
-- later request, after proposing the ingredients the catalog did not know (which can ask a
-- model). A failure in between left an approved recipe without ingredients, and a planned
-- one without its lines on the shopping notes. The app now resolves everything first and
-- then calls this: the old lines go and the new ones come, or neither.
--
-- The lines come as the app builds them (`lineRows` in src/server/import/save-recipe.ts),
-- with their ids, so that a line can name the one it may replace ("oder Petersilie"). The
-- household and the recipe are the recipe's own. Runs with the caller's rights: row level
-- security decides whose recipe it may change, as for every other write of its lines.
-- Additive, but the app of the same branch calls it: apply it before that code goes live.
create function public.replace_recipe_lines(of_recipe uuid, lines jsonb)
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
    alternative_to, original_text, note
  )
  select
    l.id, home, of_recipe, l.position, l.ingredient_id, l.proposal_id, l.quantity,
    l.quantity_max, l.unit, l.is_approximate, l.is_optional, l.secondary_quantity,
    l.secondary_unit, l.secondary_scope, l.alternative_to, l.original_text, l.note
  from jsonb_populate_recordset(null::public.recipe_ingredient, lines) l;
end;
$$;

revoke all on function public.replace_recipe_lines(uuid, jsonb) from public, anon;
grant execute on function public.replace_recipe_lines(uuid, jsonb) to authenticated, service_role;
