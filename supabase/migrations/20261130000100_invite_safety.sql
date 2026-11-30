-- Invitations, found by the review of 29 November 2026:
--
-- 1. The insert policy only checked the household, so a member could write an invitation
--    through the API in another member's name, or one that works for years. Now a row names
--    whoever inserts it and expires within the app's seven days (INVITE_DAYS in
--    src/domain/family.ts), with a minute to spare for the app server's clock.
-- 2. A member who left or was removed kept their open invitations, and could come back in
--    with a link they made before. Leaving and removing now delete them; used ones stay as
--    the record of who came in by them.
--
-- Additive: the app inserts invitations exactly so already, and the functions keep their
-- names, arguments, checks and grants (create or replace keeps the grants).

alter policy household_invite_insert on public.household_invite
  with check (
    household_id = any ((select private.my_household_ids())::uuid[])
    and created_by = (select auth.uid())
    and expires_at <= now() + interval '7 days 1 minute'
  );

-- The caller leaves their household. The admin cannot: the household would be left with
-- nobody who can remove a member.
create or replace function public.leave_household()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  own public.household_role;
begin
  select role into own from public.household_member where user_id = caller;
  if own is null then
    raise exception 'not a member';
  end if;
  if own = 'admin' then
    raise exception 'the admin cannot leave';
  end if;
  delete from public.household_invite
  where created_by = caller
    and used_at is null
    and household_id in (select household_id from public.household_member where user_id = caller);
  delete from public.household_member where user_id = caller;
end;
$$;

-- The admin of a household removes one of its other members.
create or replace function public.remove_household_member(member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  target_household uuid;
begin
  if member = caller then
    raise exception 'use leave_household to leave';
  end if;
  select m.household_id into target_household
  from public.household_member m
  where m.user_id = member
    and exists (
      select 1 from public.household_member a
      where a.household_id = m.household_id and a.user_id = caller and a.role = 'admin'
    );
  if target_household is null then
    raise exception 'member not found';
  end if;
  delete from public.household_invite
  where household_id = target_household and created_by = member and used_at is null;
  delete from public.household_member where household_id = target_household and user_id = member;
end;
$$;
