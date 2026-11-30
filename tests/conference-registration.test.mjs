// Run: node tests/conference-registration.test.mjs
// Test-only runtime: npm install --prefix output/registration-db-test --no-save --package-lock=false @electric-sql/pglite
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { PGlite } = require('../output/registration-db-test/node_modules/@electric-sql/pglite')
const db = new PGlite()
const user1 = '00000000-0000-4000-8000-000000000001'
const user2 = '00000000-0000-4000-8000-000000000002'
const unverified = '00000000-0000-4000-8000-000000000003'
try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
    create table public.profiles(user_id uuid primary key references auth.users(id), title text,
      first_name text, last_name text, gender text, institution text, department text,
      country_region text, contact_email text check(length(trim(contact_email)) > 3));
    create function public.is_admin() returns boolean language sql stable as $$ select false $$;
    insert into auth.users values
      ('${user1}', 'first@example.com', now()), ('${user2}', 'second@example.com', now()),
      ('${unverified}', 'unverified@example.com', null);
  `)
  const migration = await readFile(new URL('../supabase/migrations/202611300001_conference_registrations.sql', import.meta.url), 'utf8')
  await db.exec(migration)
  await db.exec(migration) // rerun is safe
  const asUser = async (id) => {
    await db.exec('reset role; set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id])
  }
  const profile = { first_name: 'First', last_name: 'Participant', institution: 'Test University', contact_email: 'contact@example.com' }
  const save = (data, category) => db.query('select * from public.save_conference_registration($1::jsonb, $2)', [JSON.stringify(data), category])
  await asUser(user1)
  const first = (await save({ ...profile, user_id: user2, email: 'forged@example.com', payment_status: 'paid' }, 'regular')).rows[0]
  assert.equal(first.user_id, user1)
  assert.equal(first.email, 'first@example.com')
  assert.equal(first.payment_status, 'pending')
  const updated = (await save({ ...profile, first_name: 'Updated' }, 'student')).rows[0]
  assert.equal(updated.id, first.id)
  assert.equal(updated.category, 'student')
  assert.equal((await db.query('select count(*)::int as n from public.conference_registrations')).rows[0].n, 1)
  await assert.rejects(db.exec("update public.conference_registrations set payment_status = 'paid'"), /permission denied/)
  await assert.rejects(db.exec('delete from public.conference_registrations'), /permission denied/)
  await assert.rejects(save(profile, 'invalid'), /valid participant category/)
  await asUser(user2)
  assert.equal((await db.query('select * from public.conference_registrations')).rows.length, 0)
  const second = (await save(profile, 'regular')).rows[0]
  assert.notEqual(second.id, first.id)
  await asUser(unverified)
  await assert.rejects(save(profile, 'regular'), /verified email/)
  await db.exec('reset role; set role anon')
  await assert.rejects(save(profile, 'regular'), /permission denied/)
  await db.exec('reset role')
  await db.query("update public.conference_registrations set payment_status = 'paid' where user_id = $1", [user1])
  await asUser(user1)
  await assert.rejects(save({ ...profile, first_name: 'Must roll back' }, 'regular'), /after payment is verified/)
  await db.exec('reset role')
  assert.equal((await db.query('select first_name from public.profiles where user_id = $1', [user1])).rows[0].first_name, 'Updated')
  await asUser(user1)
  const paid = (await save({ ...profile, first_name: 'Allowed update' }, 'student')).rows[0]
  assert.equal(paid.id, first.id)
  assert.equal(paid.payment_status, 'paid')
  console.log('PASS: migration rerun, server IDs, account isolation, verified email, protected payment status, atomic rollback, stable IDs and paid-profile edits.')
} finally {
  await db.close()
}
