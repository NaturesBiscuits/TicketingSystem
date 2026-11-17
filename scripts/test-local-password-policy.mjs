// Bypass the frontend and verify the local Auth service rejects weak passwords.
// No hosted requests, valid signups, passwords in logs, or mail deliveries.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getLocalSupabase } from "./local-supabase.mjs";

const { local, api } = getLocalSupabase();
for (const [requirement, password] of [
  ["minimum length", "Aa1!"],
  ["uppercase", "lowercase1!"],
  ["lowercase", "UPPERCASE1!"],
  ["number", "NoNumbers!"],
  ["symbol", "NoSymbols123"],
]) {
  const response = await fetch(new URL("/auth/v1/signup", api), {
    method: "POST",
    headers: {
      apikey: local.PUBLISHABLE_KEY || local.ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: `policy-${randomUUID()}@example.test`,
      password,
    }),
  });
  const body = await response.json();
  assert.equal(
    response.status,
    422,
    `${requirement}: expected Auth rejection, got ${response.status}`,
  );
  assert.equal(
    body.error_code || body.code,
    "weak_password",
    `${requirement}: expected weak_password`,
  );
  console.log(`PASS: Auth rejects a password missing ${requirement}.`);
}
