-- Manual profiles keep their checked smallint. KNIT years are derived from the verified roll.
alter table students
  add column program text check (program in ('B.Tech','B.Tech (Lateral Entry)','MCA')),
  add column year_offset smallint not null default 0 check (year_offset between -10 and 0),
  add constraint derived_year check (program is null or (year is null and roll is not null and branch is not null));

-- Old sessions predate the email/roll binding. Require verification before using them again.
delete from sessions where student is not null;
