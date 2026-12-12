-- Additive research evaluation upgrade; existing research-table access is preserved.
-- The FastAPI service uses the service-role adapter after owner/membership checks.
-- No direct Data API grants: review attribution and append-only events are API-controlled.
-- Preserve the existing application's access configuration. This upgrade does not
-- enable RLS, add policies, or revoke grants on any existing research table.
-- An installation without existing RLS needs a separately reviewed security change.
do $$
begin
  if exists (
    select 1 from pg_tables
    where schemaname = 'public'
      and tablename in ('studies','protocols','personas','question_guides','transcripts','simulations','gioia_analyses','comparisons')
      and not rowsecurity
  ) then
    raise exception 'Existing research tables must already have RLS enabled before this additive evaluation upgrade';
  end if;
end $$;

alter table public.studies add column if not exists reviewer_user_ids jsonb not null default '[]'::jsonb;
alter table public.transcripts add column if not exists material_kind text not null default 'private' check (material_kind in ('private', 'permitted', 'synthetic'));
alter table public.transcripts add column if not exists permission_note text not null default '';
alter table public.transcripts add column if not exists provenance jsonb not null default '{}'::jsonb;
alter table public.transcripts add column if not exists external_model_allowed boolean not null default false;
alter table public.transcripts add column if not exists public_demo_allowed boolean not null default false;
alter table public.simulations add column if not exists material_kind text not null default 'private' check (material_kind in ('private', 'permitted', 'synthetic'));
alter table public.simulations add column if not exists permission_note text not null default '';
alter table public.simulations add column if not exists external_model_allowed boolean not null default false;
alter table public.simulations add column if not exists public_demo_allowed boolean not null default false;
alter table public.simulations add column if not exists provenance jsonb not null default '{}'::jsonb;
alter table public.gioia_analyses add column if not exists payload jsonb not null default '{}'::jsonb;

create table if not exists public.evaluations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid not null references public.studies(id) on delete cascade,
  comparison_id uuid not null references public.comparisons(id) on delete cascade,
  method_version text not null,
  sources jsonb not null,
  theme_criteria jsonb not null default '[]'::jsonb,
  automated_assessment jsonb not null,
  validation_warnings jsonb not null default '[]'::jsonb,
  limitations jsonb not null default '[]'::jsonb,
  comparison_snapshot jsonb not null default '{}'::jsonb,
  gioia_analysis_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.evaluation_codes (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid not null references public.studies(id) on delete cascade,
  evaluation_id uuid not null references public.evaluations(id) on delete cascade,
  reviewer_user_id uuid not null references auth.users(id),
  first_order_concept text not null,
  second_order_theme text not null,
  aggregate_dimension text not null,
  evidence jsonb not null,
  origin text not null check (origin in ('ai_suggested', 'human_authored')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.evaluation_annotations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid not null references public.studies(id) on delete cascade,
  evaluation_id uuid not null references public.evaluations(id) on delete cascade,
  reviewer_user_id uuid not null references auth.users(id),
  evidence jsonb not null,
  note text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.evaluation_reviews (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid not null references public.studies(id) on delete cascade,
  evaluation_id uuid not null references public.evaluations(id) on delete cascade,
  reviewer_user_id uuid not null references auth.users(id),
  target_code_id uuid references public.evaluation_codes(id) on delete cascade,
  decision text not null check (decision in ('accept', 'modify', 'reject', 'judgment')),
  modified_code jsonb,
  scores jsonb not null default '{}'::jsonb,
  note text not null,
  evidence jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.evaluation_datasets (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid not null references public.studies(id) on delete cascade,
  label text not null,
  origin text not null check (origin in ('synthetic', 'permitted_research', 'original_28x28')),
  authorization_note text not null,
  interviews jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Only the five new evaluation tables receive these access controls.
-- Existing research-table RLS, policies, and grants remain unchanged.
do $$
declare research_table text;
begin
  foreach research_table in array array['evaluations','evaluation_codes','evaluation_annotations','evaluation_reviews','evaluation_datasets'] loop
    execute format('alter table public.%I enable row level security', research_table);
    execute format('revoke all on table public.%I from anon, authenticated', research_table);
    execute format('grant select, insert, update, delete on table public.%I to service_role', research_table);
    execute format('create index if not exists %I on public.%I(owner_user_id)', 'idx_' || research_table || '_owner_user_id', research_table);
  end loop;
  foreach research_table in array array['evaluation_codes','evaluation_annotations','evaluation_reviews'] loop
    execute format('create index if not exists %I on public.%I(evaluation_id)', 'idx_' || research_table || '_evaluation_id', research_table);
  end loop;
end $$;
