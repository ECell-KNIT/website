-- Keep large confidential files out of event listings and attendance queries.
create table registration_decks (
  record_id uuid primary key references records(id) on delete cascade,
  content bytea not null check (octet_length(content) between 1 and 4000000)
);
