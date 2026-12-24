-- Optional alternate second factor, assigned only by the database administrator.
alter table admins add column email_otp text
  check (email_otp is null or (email_otp=lower(email_otp) and length(email_otp)<=254));
