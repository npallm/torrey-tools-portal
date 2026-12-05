-- Core HR consulting workflows: document library, on/offboarding checklists, leave tracking,
-- compliance calendar and training, employee relations cases, and the consultant help desk.

alter table hr_documents
  add column description text,
  add column owner text,
  add column url text,
  add column body text,
  add column created_by text,
  add column created_at timestamptz not null default now(),
  add column archived_at timestamptz;

create table document_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  document_id uuid not null references hr_documents(id) on delete cascade,
  worker_id uuid not null references workers(id) on delete cascade,
  acknowledged_at timestamptz not null default now(),
  unique (document_id, worker_id)
);

create table checklist_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  kind text not null check (kind in ('onboarding', 'offboarding')),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table checklist_template_items (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references checklist_templates(id) on delete cascade,
  label text not null,
  owner_role text not null default 'hr' check (owner_role in ('hr', 'manager', 'employee', 'it')),
  due_offset_days integer not null default 0,
  position integer not null
);

create table worker_checklists (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  worker_id uuid not null references workers(id) on delete cascade,
  template_id uuid references checklist_templates(id) on delete set null,
  kind text not null check (kind in ('onboarding', 'offboarding')),
  name text not null,
  anchor_date date not null,
  separation_type text check (separation_type in ('voluntary_with_notice', 'voluntary_without_notice', 'involuntary')),
  created_by text,
  created_at timestamptz not null default now()
);

create table checklist_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  checklist_id uuid not null references worker_checklists(id) on delete cascade,
  label text not null,
  owner_role text not null default 'hr' check (owner_role in ('hr', 'manager', 'employee', 'it')),
  due_date date,
  position integer not null,
  completed_at timestamptz,
  completed_by text
);

alter table leaves_of_absence
  add column status text not null default 'approved' check (status in ('requested', 'approved', 'denied', 'closed')),
  add column notes text,
  add column created_at timestamptz not null default now();

create table training_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  worker_id uuid not null references workers(id) on delete cascade,
  course_code text not null,
  course_name text not null,
  completed_on date not null,
  expires_on date,
  provider text,
  created_at timestamptz not null default now()
);

create table compliance_task_completions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  obligation_code text not null,
  due_date date not null,
  completed_at timestamptz not null default now(),
  completed_by text,
  notes text,
  unique (organization_id, obligation_code, due_date)
);

create table er_cases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  case_number text not null,
  case_type text not null check (case_type in ('complaint', 'investigation', 'discipline', 'pip', 'accommodation', 'other')),
  subject_worker_id uuid references workers(id) on delete set null,
  reported_by text,
  summary text not null,
  status text not null default 'open' check (status in ('open', 'investigating', 'action_pending', 'closed')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  opened_on date not null default current_date,
  closed_on date,
  outcome text,
  assigned_to text,
  created_by text,
  created_at timestamptz not null default now(),
  unique (organization_id, case_number)
);

create table er_case_notes (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references er_cases(id) on delete cascade,
  author text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table help_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  subject text not null,
  category text not null check (category in ('policy', 'compliance', 'employee_relations', 'compensation', 'payroll', 'leave', 'hiring', 'other')),
  priority text not null default 'normal' check (priority in ('normal', 'urgent')),
  status text not null default 'open' check (status in ('open', 'waiting_on_client', 'resolved')),
  requested_by uuid not null references portal_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table help_request_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references help_requests(id) on delete cascade,
  author_user_id uuid references portal_users(id) on delete set null,
  author_name text not null,
  from_consultant boolean not null default false,
  body text not null,
  created_at timestamptz not null default now()
);

create index on document_acknowledgements (organization_id, worker_id);
create index on checklist_tasks (checklist_id, position);
create index on worker_checklists (organization_id, kind);
create index on training_records (organization_id, worker_id, course_code);
create index on er_case_notes (case_id, created_at);
create index on help_request_messages (request_id, created_at);
