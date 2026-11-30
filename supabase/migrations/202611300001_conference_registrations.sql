-- Run once in this project's SQL Editor before publishing the registration UI.
-- Additive: existing accounts, profiles, submissions and files are preserved.
begin;

create table if not exists public.conference_registrations (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references public.profiles(user_id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  email text not null,
  institution text not null check (length(trim(institution)) > 0),
  category text not null check (category in ('regular', 'student')),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.conference_registrations enable row level security;
revoke all on public.conference_registrations from public, anon, authenticated;
grant select on public.conference_registrations to authenticated;
drop policy if exists registration_read_own_or_admin on public.conference_registrations;
create policy registration_read_own_or_admin on public.conference_registrations
  for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

-- Only this function writes participant registrations. ID and payment status
-- cannot be chosen or changed by the participant. Both saves are one transaction.
create or replace function public.save_conference_registration(p_profile jsonb, p_category text)
returns setof public.conference_registrations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_name text;
  v_institution text := trim(coalesce(p_profile->>'institution', ''));
begin
  select email into v_email from auth.users
  where id = v_user and email_confirmed_at is not null;
  if v_user is null or v_email is null then
    raise exception 'Please sign in with a verified email account.';
  end if;
  if p_category is null or p_category not in ('regular', 'student') then
    raise exception 'Please select a valid participant category.';
  end if;
  v_name := trim(concat_ws(' ', nullif(trim(p_profile->>'first_name'), ''), nullif(trim(p_profile->>'last_name'), '')));
  if v_name = '' or v_institution = '' then
    raise exception 'Please enter your name and institution.';
  end if;

  insert into public.profiles (user_id, title, first_name, last_name, gender,
    institution, department, country_region, contact_email)
  values (v_user, coalesce(p_profile->>'title', ''), trim(coalesce(p_profile->>'first_name', '')),
    trim(coalesce(p_profile->>'last_name', '')), coalesce(p_profile->>'gender', ''),
    v_institution, coalesce(p_profile->>'department', ''), coalesce(p_profile->>'country_region', ''),
    coalesce(nullif(trim(p_profile->>'contact_email'), ''), v_email))
  on conflict (user_id) do update set title = excluded.title,
    first_name = excluded.first_name, last_name = excluded.last_name, gender = excluded.gender,
    institution = excluded.institution, department = excluded.department,
    country_region = excluded.country_region, contact_email = excluded.contact_email;

  return query
  insert into public.conference_registrations as r (user_id, name, email, institution, category)
  values (v_user, v_name, v_email, v_institution, p_category)
  on conflict (user_id) do update set name = excluded.name, email = excluded.email,
    institution = excluded.institution, category = excluded.category, updated_at = now()
  where r.payment_status <> 'paid' or r.category = excluded.category
  returning r.*;
  if not found then
    raise exception 'Please contact the secretary to change your category after payment is verified.';
  end if;
end;
$$;
revoke all on function public.save_conference_registration(jsonb, text) from public, anon;
grant execute on function public.save_conference_registration(jsonb, text) to authenticated;

comment on column public.conference_registrations.payment_status is
  'Set paid only after the organizer verifies the university receipt. A link click or email draft is not payment confirmation.';
notify pgrst, 'reload schema';
commit;
