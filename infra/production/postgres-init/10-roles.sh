#!/bin/sh
# Runs once, when the database volume is first created.
#
# Two roles instead of one superuser:
#   bagerp_owner  owns the tables; migrations and the seed run as it.
#   bagerp_app    what the API connects as: it may read and write rows, but not
#                 change tables, and not TRUNCATE the audit trail (the triggers
#                 only stop UPDATE and DELETE).
set -eu

psql -v ON_ERROR_STOP=1 \
  -v owner_pw="$OWNER_DB_PASSWORD" \
  -v app_pw="$APP_DB_PASSWORD" \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE bagerp_owner LOGIN PASSWORD :'owner_pw';
CREATE ROLE bagerp_app LOGIN PASSWORD :'app_pw';

ALTER DATABASE bagerp OWNER TO bagerp_owner;
ALTER SCHEMA public OWNER TO bagerp_owner;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO bagerp_app;

-- The job queue (pg-boss) creates and owns its own "pgboss" schema.
GRANT CONNECT, CREATE ON DATABASE bagerp TO bagerp_app;

-- Every table and sequence the owner creates from now on.
ALTER DEFAULT PRIVILEGES FOR ROLE bagerp_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO bagerp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE bagerp_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO bagerp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE bagerp_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO bagerp_app;
SQL
