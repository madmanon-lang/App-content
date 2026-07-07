-- Content Calendar Validation App — initial schema, RLS policies, and storage setup.
-- Run this once against a fresh Supabase project (SQL Editor or `supabase db push`).

-- =========================================================================
-- Extensions
-- =========================================================================
create extension if not exists "pgcrypto";

-- =========================================================================
-- Enums
-- =========================================================================
create type public.user_kind as enum ('agency', 'client');
create type public.agency_role as enum ('admin', 'member');
create type public.platform as enum ('instagram', 'facebook', 'tiktok');
create type public.media_type as enum ('photo', 'video');
create type public.content_status as enum (
  'draft',
  'pending_review',
  'changes_requested',
  'approved',
  'published'
);

-- =========================================================================
-- Tables
-- =========================================================================

-- One row per auth.users, extended with app-level identity/role info.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  kind public.user_kind not null,
  agency_role public.agency_role, -- null when kind = 'client'
  created_at timestamptz not null default now(),
  constraint agency_role_only_for_agency check (
    (kind = 'agency' and agency_role is not null) or
    (kind = 'client' and agency_role is null)
  )
);

-- A client brand the agency works for.
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_url text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Which client-side profiles belong to which client (a client can have several contacts).
create table public.client_members (
  client_id uuid not null references public.clients (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (client_id, profile_id)
);

-- A single piece of content (post) in the editorial calendar.
create table public.content_items (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  title text,
  caption text not null default '',
  media_type public.media_type not null,
  media_path text not null, -- path inside the `content-media` storage bucket
  platforms public.platform[] not null default '{}',
  scheduled_at timestamptz not null,
  status public.content_status not null default 'draft',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index content_items_client_scheduled_idx
  on public.content_items (client_id, scheduled_at);

-- Discussion thread on a content item (agency <-> client back and forth).
create table public.content_comments (
  id uuid primary key default gen_random_uuid(),
  content_id uuid not null references public.content_items (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create index content_comments_content_idx
  on public.content_comments (content_id, created_at);

-- =========================================================================
-- updated_at trigger for content_items
-- =========================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger content_items_set_updated_at
  before update on public.content_items
  for each row
  execute function public.set_updated_at();

-- =========================================================================
-- Auto-create a profile row from auth.users metadata.
-- The admin API route sets raw_user_meta_data = { full_name, kind, agency_role }
-- when creating a user, so this trigger just mirrors it into public.profiles.
-- =========================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, kind, agency_role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email),
    coalesce((new.raw_user_meta_data ->> 'kind')::public.user_kind, 'client'),
    nullif(new.raw_user_meta_data ->> 'agency_role', '')::public.agency_role
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- =========================================================================
-- Helper functions (security definer to avoid RLS recursion on profiles)
-- =========================================================================
create or replace function public.is_agency()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and kind = 'agency'
  );
$$;

create or replace function public.is_agency_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and kind = 'agency' and agency_role = 'admin'
  );
$$;

create or replace function public.is_client_member(target_client_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.client_members
    where client_id = target_client_id and profile_id = auth.uid()
  );
$$;

grant execute on function public.is_agency() to authenticated;
grant execute on function public.is_agency_admin() to authenticated;
grant execute on function public.is_client_member(uuid) to authenticated;

-- =========================================================================
-- RLS
-- =========================================================================
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.client_members enable row level security;
alter table public.content_items enable row level security;
alter table public.content_comments enable row level security;

-- profiles: everyone can read their own row; agency staff can read all profiles.
-- All writes happen server-side with the service role key (admin API route / trigger).
create policy profiles_select on public.profiles
  for select
  using (id = auth.uid() or public.is_agency());

-- clients: agency sees everything; client contacts see only their own client.
create policy clients_select on public.clients
  for select
  using (public.is_agency() or public.is_client_member(id));

create policy clients_insert on public.clients
  for insert
  with check (public.is_agency());

create policy clients_update on public.clients
  for update
  using (public.is_agency())
  with check (public.is_agency());

create policy clients_delete on public.clients
  for delete
  using (public.is_agency());

-- client_members: agency manages membership; a client contact can see their teammates.
create policy client_members_select on public.client_members
  for select
  using (public.is_agency() or public.is_client_member(client_id));

create policy client_members_insert on public.client_members
  for insert
  with check (public.is_agency());

create policy client_members_delete on public.client_members
  for delete
  using (public.is_agency());

-- content_items: agency has full access. Client contacts can only read items for
-- their own client, and never drafts (drafts are agency-internal until sent for review).
create policy content_items_select on public.content_items
  for select
  using (
    public.is_agency()
    or (public.is_client_member(client_id) and status <> 'draft')
  );

create policy content_items_insert on public.content_items
  for insert
  with check (public.is_agency());

create policy content_items_update on public.content_items
  for update
  using (public.is_agency())
  with check (public.is_agency());

create policy content_items_delete on public.content_items
  for delete
  using (public.is_agency());

-- content_comments: readable/writable by agency, or by a client member of the
-- underlying content's client (as long as the content isn't a private draft).
create policy content_comments_select on public.content_comments
  for select
  using (
    public.is_agency()
    or exists (
      select 1 from public.content_items ci
      where ci.id = content_comments.content_id
        and ci.status <> 'draft'
        and public.is_client_member(ci.client_id)
    )
  );

create policy content_comments_insert on public.content_comments
  for insert
  with check (
    author_id = auth.uid()
    and (
      public.is_agency()
      or exists (
        select 1 from public.content_items ci
        where ci.id = content_comments.content_id
          and ci.status <> 'draft'
          and public.is_client_member(ci.client_id)
      )
    )
  );

-- =========================================================================
-- Client-facing status transitions.
-- Clients never get a direct UPDATE grant on content_items — they can only
-- move a pending_review item to approved/changes_requested via this RPC,
-- which also (optionally) records the comment explaining the decision.
-- =========================================================================
create or replace function public.set_content_status(
  p_content_id uuid,
  p_new_status public.content_status,
  p_comment text default null
)
returns public.content_items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.content_items;
begin
  select * into v_item from public.content_items where id = p_content_id;

  if v_item.id is null then
    raise exception 'content not found';
  end if;

  if not public.is_client_member(v_item.client_id) then
    raise exception 'not authorized for this client';
  end if;

  if v_item.status <> 'pending_review' then
    raise exception 'only content pending review can be approved or sent back';
  end if;

  if p_new_status not in ('approved', 'changes_requested') then
    raise exception 'invalid status transition';
  end if;

  if p_new_status = 'changes_requested' and coalesce(trim(p_comment), '') = '' then
    raise exception 'a comment is required when requesting changes';
  end if;

  update public.content_items
    set status = p_new_status
    where id = p_content_id
    returning * into v_item;

  if coalesce(trim(p_comment), '') <> '' then
    insert into public.content_comments (content_id, author_id, body)
    values (p_content_id, auth.uid(), p_comment);
  end if;

  return v_item;
end;
$$;

grant execute on function public.set_content_status(uuid, public.content_status, text) to authenticated;

-- =========================================================================
-- Storage: bucket + policies for content media (photos/videos).
-- Objects are stored as `${client_id}/${content_id}/${filename}`.
-- =========================================================================
insert into storage.buckets (id, name, public)
values ('content-media', 'content-media', false)
on conflict (id) do nothing;

create policy content_media_select on storage.objects
  for select
  using (
    bucket_id = 'content-media'
    and (
      public.is_agency()
      or public.is_client_member(((storage.foldername(name))[1])::uuid)
    )
  );

create policy content_media_insert on storage.objects
  for insert
  with check (bucket_id = 'content-media' and public.is_agency());

create policy content_media_update on storage.objects
  for update
  using (bucket_id = 'content-media' and public.is_agency())
  with check (bucket_id = 'content-media' and public.is_agency());

create policy content_media_delete on storage.objects
  for delete
  using (bucket_id = 'content-media' and public.is_agency());
