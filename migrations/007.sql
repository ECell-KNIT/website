-- Optional persistent media for function deployments. Existing disk files are untouched.
create table media_files (
  name text primary key check (name ~ '^[a-f0-9]{32}[.](webp|pdf)$'),
  content bytea not null,
  stored_at timestamptz not null default now()
);
