-- Three tables that were never used: nothing in the app, its scripts or the database's
-- functions reads or writes them, and they are empty in the family's project
-- (checked 2 December 2026). Dropped as decided on 24 November 2026.
--
--   shopping_line        the derived lines of a note were to be stored; they are computed
--                        from the plan on every load instead (docs/SHOPPING.md).
--   recurring_item,      things bought every week without a recipe, switched on per week;
--   week_recurring_item  never built: the Merkzettel and a note's own lines took that place.
--
-- No cascade: if anything depended on them after all, the migration stops here instead of
-- taking it along. The receipt tables stay; receipts are still planned.

drop table public.week_recurring_item;
drop table public.recurring_item;
drop table public.shopping_line;
