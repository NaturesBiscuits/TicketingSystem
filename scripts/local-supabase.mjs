import { spawnSync } from "node:child_process";

export function getLocalSupabase() {
  // All shell text is constant. No account input or secret is interpolated.
  const windows = process.platform === "win32";
  const cli = spawnSync(
    windows ? process.env.ComSpec || "cmd.exe" : "pnpm",
    windows
      ? ["/d", "/s", "/c", "pnpm.cmd dlx supabase@3.1.0 status --output json"]
      : ["dlx", "supabase@3.1.0", "status", "--output", "json"],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  if (cli.status !== 0)
    throw new Error(
      "Start local Supabase first (pnpm dlx supabase@3.1.0 start).",
    );
  const local = JSON.parse(cli.stdout);
  const api = new URL(local.API_URL);
  if (
    !["127.0.0.1", "localhost"].includes(api.hostname) ||
    api.port !== "54321"
  ) {
    throw new Error(
      "Refusing to access anything except local Supabase on port 54321.",
    );
  }
  return { local, api };
}
