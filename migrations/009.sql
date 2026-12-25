-- Existing logins keep their token and original deadline. Only new student
-- sign-ins can request a persistent cookie. Public device IDs are not credentials.
alter table sessions
  add column device_id uuid not null default gen_random_uuid() unique,
  add column device_label text not null default 'Browser',
  add column remembered boolean not null default false,
  add column issued_at timestamptz not null default clock_timestamp(),
  add column rotated_at timestamptz not null default clock_timestamp(),
  add constraint student_remember_only check (not remembered or kind = 'student');

create index sessions_by_student on sessions(student, expires) where student is not null;
