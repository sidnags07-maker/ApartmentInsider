-- The server's secret key acts as the "service_role" role. It bypasses RLS,
-- but it still needs table GRANTS, which this project doesn't add automatically.
-- Used by server-only jobs like the RentCast sync.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Also cover tables created in future migrations.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
