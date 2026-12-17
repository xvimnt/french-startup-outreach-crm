-- Cold Reach CRM Schema for Supabase (PostgreSQL)

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  domain text,
  website text,
  description text,
  country text not null default 'France',
  city text,
  industry text,
  english_friendly boolean not null default true,
  source text not null default 'manual',
  source_url text,
  siren text,
  batch_or_stage text,
  team_size integer,
  size_bucket text generated always as (
    case
      when team_size is null then 'unknown'
      when team_size < 25 then 'small'
      when team_size <= 50 then 'medium'
      else 'scaleup'
    end
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists companies_domain_unique_idx
  on public.companies (lower(domain))
  where domain is not null and domain <> '';

create index if not exists companies_source_idx on public.companies (source);
create index if not exists companies_english_friendly_idx on public.companies (english_friendly);

create trigger companies_set_updated_at
  before update on public.companies
  for each row execute function public.set_updated_at();

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  full_name text not null,
  first_name text,
  last_name text,
  role text,
  role_category text not null default 'other'
    check (role_category in ('cto', 'eng_manager', 'ceo', 'talent_tech', 'external_recruiter', 'other')),
  email text,
  email_status text not null default 'missing'
    check (email_status in ('missing', 'guessed', 'verified', 'bounced')),
  linkedin_url text,
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists contacts_email_unique_idx
  on public.contacts (lower(email))
  where email is not null and email <> '';

create index if not exists contacts_company_id_idx on public.contacts (company_id);
create index if not exists contacts_email_status_idx on public.contacts (email_status);
create index if not exists contacts_role_category_idx on public.contacts (role_category);

create trigger contacts_set_updated_at
  before update on public.contacts
  for each row execute function public.set_updated_at();

create table if not exists public.outreach_logs (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'drafted', 'sent', 'replied', 'interview', 'rejected', 'archived')),
  subject text,
  body text,
  channel text not null default 'email'
    check (channel in ('email', 'linkedin')),
  notes text,
  sent_at timestamptz,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists outreach_logs_contact_unique_idx
  on public.outreach_logs (contact_id);

create index if not exists outreach_logs_company_id_idx on public.outreach_logs (company_id);
create index if not exists outreach_logs_status_idx on public.outreach_logs (status);

create trigger outreach_logs_set_updated_at
  before update on public.outreach_logs
  for each row execute function public.set_updated_at();

alter table public.companies enable row level security;
alter table public.contacts enable row level security;
alter table public.outreach_logs enable row level security;
