create extension if not exists "pgcrypto";

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table if not exists public.studies (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.protocols (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid references public.studies(id) on delete cascade,
  name text not null,
  shared_context text not null default '',
  interview_style_guidance text not null default '',
  consistency_rules text not null default '',
  analysis_focus text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.personas (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid references public.studies(id) on delete cascade,
  name text not null,
  age integer,
  job text not null default 'Professional',
  education text not null default 'Not specified',
  personality text not null default 'Not specified',
  original_text text not null default '',
  opinions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.question_guides (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid references public.studies(id) on delete cascade,
  name text not null,
  questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.transcripts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid references public.studies(id) on delete cascade,
  name text not null,
  content text not null,
  source_type text not null default 'text',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.simulations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid references public.studies(id) on delete cascade,
  persona_id uuid references public.personas(id) on delete set null,
  question_guide_id uuid references public.question_guides(id) on delete set null,
  protocol_id uuid references public.protocols(id) on delete set null,
  responses jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.gioia_analyses (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid references public.studies(id) on delete cascade,
  simulation_id uuid references public.simulations(id) on delete cascade,
  protocol_id uuid references public.protocols(id) on delete set null,
  markdown text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.comparisons (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid references public.studies(id) on delete cascade,
  transcript_id uuid references public.transcripts(id) on delete cascade,
  simulation_id uuid references public.simulations(id) on delete cascade,
  protocol_id uuid references public.protocols(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  study_id uuid references public.studies(id) on delete set null,
  customer_name text not null,
  customer_email text not null,
  product_area text not null default 'General workspace',
  category text not null default 'other' check (category in ('bug', 'account', 'billing', 'feature', 'research-workflow', 'other')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  subject text not null,
  description text not null,
  status text not null default 'triaged' check (status in ('new', 'triaged', 'waiting_on_customer', 'resolved')),
  ai_summary text not null default '',
  suggested_response text not null default '',
  next_action text not null default '',
  escalation_required boolean not null default false,
  tags jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.user_data_consents (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('accepted', 'declined')),
  consented_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_studies_updated_at on public.studies;
create trigger trg_studies_updated_at
before update on public.studies
for each row execute function public.set_updated_at();

drop trigger if exists trg_protocols_updated_at on public.protocols;
create trigger trg_protocols_updated_at
before update on public.protocols
for each row execute function public.set_updated_at();

drop trigger if exists trg_personas_updated_at on public.personas;
create trigger trg_personas_updated_at
before update on public.personas
for each row execute function public.set_updated_at();

drop trigger if exists trg_question_guides_updated_at on public.question_guides;
create trigger trg_question_guides_updated_at
before update on public.question_guides
for each row execute function public.set_updated_at();

drop trigger if exists trg_transcripts_updated_at on public.transcripts;
create trigger trg_transcripts_updated_at
before update on public.transcripts
for each row execute function public.set_updated_at();

drop trigger if exists trg_simulations_updated_at on public.simulations;
create trigger trg_simulations_updated_at
before update on public.simulations
for each row execute function public.set_updated_at();

drop trigger if exists trg_gioia_analyses_updated_at on public.gioia_analyses;
create trigger trg_gioia_analyses_updated_at
before update on public.gioia_analyses
for each row execute function public.set_updated_at();

drop trigger if exists trg_comparisons_updated_at on public.comparisons;
create trigger trg_comparisons_updated_at
before update on public.comparisons
for each row execute function public.set_updated_at();

drop trigger if exists trg_support_tickets_updated_at on public.support_tickets;
create trigger trg_support_tickets_updated_at
before update on public.support_tickets
for each row execute function public.set_updated_at();

drop trigger if exists trg_user_data_consents_updated_at on public.user_data_consents;
create trigger trg_user_data_consents_updated_at
before update on public.user_data_consents
for each row execute function public.set_updated_at();

create index if not exists idx_studies_owner_user_id on public.studies(owner_user_id);
create index if not exists idx_protocols_owner_user_id on public.protocols(owner_user_id);
create index if not exists idx_personas_owner_user_id on public.personas(owner_user_id);
create index if not exists idx_question_guides_owner_user_id on public.question_guides(owner_user_id);
create index if not exists idx_transcripts_owner_user_id on public.transcripts(owner_user_id);
create index if not exists idx_simulations_owner_user_id on public.simulations(owner_user_id);
create index if not exists idx_gioia_analyses_owner_user_id on public.gioia_analyses(owner_user_id);
create index if not exists idx_comparisons_owner_user_id on public.comparisons(owner_user_id);
create index if not exists idx_support_tickets_owner_user_id on public.support_tickets(owner_user_id);
create index if not exists idx_support_tickets_study_id on public.support_tickets(study_id);
create unique index if not exists idx_user_data_consents_owner_user_id on public.user_data_consents(owner_user_id);

-- Research evaluation upgrade. Review/apply to a development database before deployment.
-- The FastAPI service uses the service-role adapter after owner/membership checks.
-- No direct Data API grants: review attribution and append-only events are API-controlled.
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

-- All research access goes through authenticated FastAPI ownership and membership checks.
-- Keep private transcripts inaccessible through direct browser Data API queries.
do $$
declare research_table text;
begin
  foreach research_table in array array['studies','protocols','personas','question_guides','transcripts','simulations','gioia_analyses','comparisons','evaluations','evaluation_codes','evaluation_annotations','evaluation_reviews','evaluation_datasets'] loop
    execute format('alter table public.%I enable row level security', research_table);
    execute format('revoke all on table public.%I from anon, authenticated', research_table);
    execute format('grant select, insert, update, delete on table public.%I to service_role', research_table);
    execute format('create index if not exists %I on public.%I(owner_user_id)', 'idx_' || research_table || '_owner_user_id', research_table);
  end loop;
  foreach research_table in array array['evaluation_codes','evaluation_annotations','evaluation_reviews'] loop
    execute format('create index if not exists %I on public.%I(evaluation_id)', 'idx_' || research_table || '_evaluation_id', research_table);
  end loop;
end $$;
