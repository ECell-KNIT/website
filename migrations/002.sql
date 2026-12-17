alter table challenges drop constraint challenges_pkey,
  add primary key (email, token);
