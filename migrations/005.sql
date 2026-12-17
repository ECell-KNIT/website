-- The revision changes in the same transaction as the content it protects.
create table public_revision (
 singleton boolean primary key default true check (singleton),
 revision bigint not null default 0
);
insert into public_revision default values;
create function bump_public_revision() returns trigger language plpgsql as $$
begin
 if tg_op='TRUNCATE' or coalesce(new.kind,old.kind) in
 ('homepage','contact','academic','impact','privacy','faqs','events','people','startups','posts','categories','resources') then
    update public_revision set revision=revision+1;
 end if;
 return null;
end;
$$;
create trigger public_record_change after insert or update or delete on records
 for each row execute function bump_public_revision();
create trigger public_record_reset after truncate on records
 for each statement execute function bump_public_revision();
