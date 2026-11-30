-- Seelen, the Swabian bread, in every household's catalog (30 November 2026). A recipe for
-- one asked for "0,75 Seele"; the catalog did not know it, so planned for four the note read
-- "3x Seele", the name as printed. Now it is bread like Brötchen and Brezeln: counted by the
-- piece, "1x Seele" and "3x Seelen", with the bread and from the bakery where a shopping day
-- goes there. A household that knows Seele already, under either name, keeps its own.
insert into public.ingredient
  (household_id, name, synonyms, aisle_group_id, preferred_shop_id, default_unit, buying_mode, shelf_life_days)
select h.id, 'Seelen', array['Seele'], aisle.id, shop.id, 'Stück', 'count', 1
from public.household h
join public.aisle_group aisle on aisle.household_id = h.id and aisle.name = 'Brot & Backwaren'
join lateral (
  -- Where the household buys its Brötchen, otherwise where it shops by default.
  select s.id
  from public.shop s
  where s.household_id = h.id
  order by
    s.id in (
      select i.preferred_shop_id from public.ingredient i
      where i.household_id = h.id and lower(i.name) = 'brötchen'
    ) desc,
    s.is_default desc,
    s.sort_order
  limit 1
) shop on true
where not exists (
  select 1 from public.ingredient i, unnest(array[i.name] || i.synonyms) as n (word)
  where i.household_id = h.id and lower(n.word) in ('seele', 'seelen')
)
on conflict (household_id, lower(name)) do nothing;

-- The recipe lines that waited for a Seele are Seelen now, as if the household had said so
-- in "Neue Zutaten" (`acceptAsSynonyms`): those of a proposal of that name, and those read
-- without one whose printed line is an amount and the word alone ("0,75 Seele").
with seele as (
  select distinct on (i.household_id) i.household_id, i.id
  from public.ingredient i, unnest(array[i.name] || i.synonyms) as n (word)
  where lower(n.word) in ('seele', 'seelen')
  order by i.household_id, i.created_at
),
proposal as (
  select p.id, seele.id as ingredient_id
  from public.ingredient_proposal p
  join seele on seele.household_id = p.household_id
  where lower(p.name) in ('seele', 'seelen')
),
linked as (
  update public.recipe_ingredient r
  set ingredient_id = seele.id, proposal_id = null
  from seele
  where r.household_id = seele.household_id
    and r.ingredient_id is null
    and (
      r.proposal_id in (select id from proposal)
      or (
        r.proposal_id is null
        and lower(regexp_replace(r.original_text, '^[0-9.,/½¼¾⅓⅔⅛ -]*', '')) in ('seele', 'seelen')
      )
    )
)
update public.ingredient_proposal p
set status = 'accepted', resolved_ingredient_id = proposal.ingredient_id, resolved_at = now()
from proposal
where p.id = proposal.id and p.status = 'open';
