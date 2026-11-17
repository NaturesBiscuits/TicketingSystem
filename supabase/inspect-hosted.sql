-- READ ONLY: run in the hosted SQL Editor before considering deployment.
-- These results contain schema/configuration, not account credentials or rows.
select current_setting('server_version') as server_version;
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns where table_schema = 'public'
order by table_name, ordinal_position;
select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies where schemaname = 'public' order by tablename, policyname;
select event_object_schema, event_object_table, trigger_name, action_statement
from information_schema.triggers where event_object_schema in ('public', 'auth')
order by event_object_schema, event_object_table, trigger_name;
select n.nspname as schema_name, c.relname as table_name, con.conname,
  pg_get_constraintdef(con.oid) as definition
from pg_constraint con join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' order by c.relname, con.conname;
select grantee, table_name, privilege_type from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated', 'PUBLIC')
order by table_name, grantee, privilege_type;
select grantee, table_name, column_name, privilege_type from information_schema.column_privileges
where table_schema = 'public' and grantee in ('anon', 'authenticated', 'PUBLIC')
order by table_name, column_name, grantee;
select tablename, indexname, indexdef from pg_indexes
where schemaname = 'public' or (schemaname = 'auth' and tablename = 'users')
order by schemaname, tablename, indexname;
