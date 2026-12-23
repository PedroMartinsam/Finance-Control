-- Reproduz o que o Supabase já traz pronto (somente testes locais)
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role authenticator login noinherit password 'x'; grant anon,authenticated,service_role to authenticator;
create schema extensions; create extension if not exists pgcrypto with schema extensions;
create schema auth;
create table auth.users(id uuid primary key default gen_random_uuid(), email text unique, encrypted_password text, raw_user_meta_data jsonb default '{}', email_confirmed_at timestamptz, created_at timestamptz default now());
create table auth.refresh(token text primary key, user_id uuid references auth.users on delete cascade, revoked boolean default false);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims',true)::jsonb->>'sub','')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claims',true)::jsonb->>'role' $$;
grant usage on schema auth to anon,authenticated,service_role; grant execute on all functions in schema auth to public;
grant usage on schema public to anon,authenticated,service_role;
alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
alter default privileges in schema public grant all on sequences to anon,authenticated,service_role;
alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
