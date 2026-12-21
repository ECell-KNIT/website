create table consent_events (
  student uuid references students(id) on delete cascade,
  purpose text not null,
  notice_version text not null check (notice_version ~ '^[0-9a-f]{64}$'),
  recorded_at timestamptz not null default now()
);
create index consent_expiry on consent_events(recorded_at);
create index consent_student on consent_events(student);
