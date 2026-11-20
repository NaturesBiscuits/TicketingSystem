import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { APIError } from "@/services/errors";
import { toAPIError } from "@/services/supabase/errors";
import type { LabOverview, LabRunResult, LabScenario } from "./lab";

/** Public scoreboard: anyone may read it. */
export async function getLabOverview(): Promise<LabOverview> {
  const { data, error } = await getSupabaseBrowserClient().rpc("lab_overview");
  if (error) throw toAPIError(error);
  return data as LabOverview;
}

/** The visitor (or the whole site) used up its run budget for now. */
export class LabLimitError extends APIError {
  constructor(
    message: string,
    /** Seconds until the next run is allowed. */
    public retryAfter: number,
  ) {
    super("INVALID_REQUEST", message);
    this.name = "LabLimitError";
  }
}

/** Runs happen on the server, which alone holds the key that drives the bots. */
export async function runLab(
  scenario: LabScenario,
  bots: number,
): Promise<LabRunResult> {
  let response: Response;
  try {
    response = await fetch("/api/lab/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenario, bots }),
    });
  } catch {
    throw new APIError(
      "NETWORK_ERROR",
      "We couldn’t reach the lab. Check your connection and try again.",
    );
  }
  const body = (await response.json().catch(() => null)) as
    | (LabRunResult & { message?: string; retryAfter?: number })
    | null;
  if (response.status === 429 && body?.retryAfter)
    throw new LabLimitError(
      body.message ?? "The lab needs a break. Try again shortly.",
      body.retryAfter,
    );
  if (!response.ok || !body?.summary)
    throw new APIError(
      "INVALID_REQUEST",
      body?.message ?? "The lab run didn’t finish. Try again.",
    );
  return body;
}
