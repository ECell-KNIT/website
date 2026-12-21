\set ON_ERROR_STOP on

\getenv migrator_password POSTGRES_MIGRATOR_PASSWORD
\getenv app_password POSTGRES_APP_PASSWORD

BEGIN;

DO $$
BEGIN
    IF current_database() <> 'knit' THEN
        RAISE EXCEPTION 'Unexpected database';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_roles WHERE rolname = 'ecell_migrator'
    ) THEN
        CREATE ROLE ecell_migrator NOLOGIN;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_roles WHERE rolname = 'ecell_app'
    ) THEN
        CREATE ROLE ecell_app NOLOGIN;
    END IF;
END
$$;

ALTER ROLE ecell_migrator
    LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOREPLICATION NOBYPASSRLS
    PASSWORD :'migrator_password';

ALTER ROLE ecell_app
    LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOREPLICATION NOBYPASSRLS
    PASSWORD :'app_password';

REVOKE CREATE ON SCHEMA public FROM PUBLIC;

GRANT CONNECT ON DATABASE knit TO ecell_migrator, ecell_app;

GRANT USAGE, CREATE ON SCHEMA public TO ecell_migrator;
GRANT USAGE ON SCHEMA public TO ecell_app;
-- Transfer existing application tables to the migration role.
ALTER TABLE IF EXISTS public.admins OWNER TO ecell_migrator;
ALTER TABLE IF EXISTS public.students OWNER TO ecell_migrator;
ALTER TABLE IF EXISTS public.sessions OWNER TO ecell_migrator;
ALTER TABLE IF EXISTS public.challenges OWNER TO ecell_migrator;
ALTER TABLE IF EXISTS public.buckets OWNER TO ecell_migrator;
ALTER TABLE IF EXISTS public.receipts OWNER TO ecell_migrator;
ALTER TABLE IF EXISTS public.records OWNER TO ecell_migrator;
ALTER TABLE IF EXISTS public.subscribers OWNER TO ecell_migrator;
ALTER TABLE IF EXISTS public.jobs OWNER TO ecell_migrator;
ALTER TABLE IF EXISTS public.activity OWNER TO ecell_migrator;
ALTER TABLE IF EXISTS public.public_revision OWNER TO ecell_migrator;
ALTER TABLE IF EXISTS public.migrations OWNER TO ecell_migrator;

-- Transfer ownership of the existing trigger function.
DO $$
BEGIN
    IF to_regprocedure('public.bump_public_revision()') IS NOT NULL THEN
        ALTER FUNCTION public.bump_public_revision()
            OWNER TO ecell_migrator;
    END IF;
END
$$;
COMMIT;