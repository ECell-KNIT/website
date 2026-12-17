-- Protect enum fields even when maintenance SQL bypasses the form validators.
alter table records add constraint record_enums check ((
  case kind
    when 'events' then d->>'mode' in ('None','Internal','External')
    when 'people' then d->>'group' in ('Professor in charge','Team','Alumni')
    when 'announcements' then d->>'state' in ('Live','Draft')
    when 'rounds' then d->>'state' in ('Draft','Active','Results released')
    when 'attendance' then d->>'status' in ('Confirmed','Waitlisted','Attended')
    when 'applications' then d->>'status' in ('New','Under review','Shortlisted','Rejected','Withdrawn')
    when 'ideas' then d->>'status' in ('Received','Under review','Shortlisted','Scheduled','Declined')
    when 'connections' then d->>'status' in ('Pending','Accepted','Declined')
    when 'requests' then d->>'status' in ('Requested','Accepted','Rescheduled','Declined')
    when 'reports' then d->>'status' in ('Open','Dismissed','Suspend listing','Reinstate listing')
    else true
  end
) is true);

-- 001 already covers (kind, starts), (kind, status) and unique (kind, slug).
-- IST minute strings sort chronologically. Match the expressions used by public queries.
create index by_end on records(kind,(d->>'ends'));
create index published_slug on records(kind,(d->>'slug')) where d->>'published'='yes';
