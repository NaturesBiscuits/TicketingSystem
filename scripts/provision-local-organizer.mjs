// Local only. Reads transient keys from CLI stdout; never writes them to disk.
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { getLocalSupabase } from "./local-supabase.mjs";

const { local, api } = getLocalSupabase();
const password = process.env.LOCAL_ORGANIZER_PASSWORD;
if (!password)
  throw new Error(
    "Set LOCAL_ORGANIZER_PASSWORD to your chosen strong password.",
  );
const email = process.env.LOCAL_ORGANIZER_EMAIL || "organizer@ticketing.local";
const supabase = createClient(
  api.href,
  local.SECRET_KEY || local.SERVICE_ROLE_KEY,
  {
    auth: { persistSession: false, autoRefreshToken: false },
  },
);
const { data: listing, error: listError } = await supabase.auth.admin.listUsers(
  { perPage: 1000 },
);
if (listError) throw new Error(listError.message);
const existing = listing.users.find((user) => user.email === email);
const attributes = {
  email,
  password,
  email_confirm: true,
  user_metadata: { name: "Local Demo Organizer" },
};
const { data, error } = existing
  ? await supabase.auth.admin.updateUserById(existing.id, attributes)
  : await supabase.auth.admin.createUser(attributes);
if (error) throw new Error(error.message);
const id = data.user.id;
if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Unexpected user ID.");
// Native executable + stdin: no passwords or keys in process arguments or SQL.
execFileSync(
  "docker",
  [
    "exec",
    "-i",
    "supabase_db_TicketingSystem",
    "psql",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-v",
    "ON_ERROR_STOP=1",
  ],
  {
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
    input: `begin;
    do $$ begin
      if not exists (select 1 from public.organizers where id = '10000000-0000-4000-8000-000000000010') then
        raise exception 'Run the local seed first';
      end if;
    end $$;
    update public.profiles set role = 'ORGANIZER' where id = '${id}';
    delete from public.organizer_members where organizer_id = '10000000-0000-4000-8000-000000000010' and role = 'OWNER';
    update public.organizers set owner_user_id = '${id}' where id = '10000000-0000-4000-8000-000000000010';
    insert into public.organizer_members (organizer_id,user_id,role)
      values ('10000000-0000-4000-8000-000000000010','${id}','OWNER')
      on conflict (organizer_id,user_id) do update set role = 'OWNER';
    commit;`,
  },
);
console.log(
  `Local organizer ready: ${email}. Sign in with the password you supplied.`,
);
console.log(
  "Organizer pages still use mocks until Phase 2 connects the services.",
);
