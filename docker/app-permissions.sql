\set ON_ERROR_STOP on

BEGIN;

DO $$
BEGIN
    IF current_database() <> 'knit' THEN
        RAISE EXCEPTION 'Unexpected database';
    END IF;
END
$$;

-- Remove previous application table privileges.
REVOKE ALL PRIVILEGES ON TABLE
    public.records,
    public.students,
    public.jobs,
    public.subscribers,
    public.buckets,
    public.sessions,
    public.challenges,
    public.receipts,
    public.activity,
    public.admins,
    public.public_revision,
    public.migrations
FROM ecell_app;

-- Application data management.
GRANT SELECT, INSERT, UPDATE, DELETE
ON public.records, public.students, public.jobs,
   public.subscribers, public.buckets, public.sessions
TO ecell_app;

-- Authentication and form submissions.
GRANT SELECT, INSERT, DELETE
ON public.challenges, public.receipts
TO ecell_app;

-- Limited consent records and retention cleanup.
REVOKE ALL PRIVILEGES ON TABLE public.consent_events FROM ecell_app;
GRANT SELECT, INSERT, DELETE ON public.consent_events TO ecell_app;

REVOKE ALL PRIVILEGES ON public.media_files FROM ecell_app;
GRANT SELECT, INSERT, DELETE ON public.media_files TO ecell_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.registration_decks TO ecell_app;

-- Activity logging.
GRANT SELECT, INSERT
ON public.activity TO ecell_app;

-- Administrator authentication.
GRANT SELECT ON public.admins TO ecell_app;

GRANT UPDATE (device, last_step)
ON public.admins TO ecell_app;

-- Public cache revision tracking.
GRANT SELECT, UPDATE
ON public.public_revision TO ecell_app;

-- Migration status verification.
GRANT SELECT ON public.migrations TO ecell_app;

-- Sequence access for database backups.
GRANT SELECT
ON SEQUENCE public.records_pos_seq,
            public.jobs_id_seq
TO ecell_app;

COMMIT;