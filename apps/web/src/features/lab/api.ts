import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { APIError } from "@/services/errors";
import { toAPIError } from "@/services/supabase/errors";
import type { LabOverview, LabRunResult, LabScenario } from "./lab";
import type { GroupRunResult } from "./groups";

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

/** POSTs to a lab runner; turns its refusals into errors the page can show. */
async function postLab<T>(
  url: string,
  body: Record<string, unknown>,
  finished: (body: T) => boolean,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new APIError(
      "NETWORK_ERROR",
      "We couldn’t reach the lab. Check your connection and try again.",
    );
  }
  const data = (await response.json().catch(() => null)) as
    | (T & { message?: string; retryAfter?: number })
    | null;
  if (response.status === 429 && data?.retryAfter)
    throw new LabLimitError(
      data.message ?? "The lab needs a break. Try again shortly.",
      data.retryAfter,
    );
  if (!response.ok || !data || !finished(data))
    throw new APIError(
      "INVALID_REQUEST",
      data?.message ?? "The lab run didn’t finish. Try again.",
    );
  return data;
}

/** Runs happen on the server, which alone holds the key that drives the bots. */
export const runLab = (scenario: LabScenario, bots: number) =>
  postLab<LabRunResult>("/api/lab/run", { scenario, bots }, (r) => !!r.summary);

/** The group seating race: a crowd of fans, up to three rounds. */
export const runGroupLab = (fans: number) =>
  postLab<GroupRunResult>(
    "/api/lab/groups",
    { fans },
    (r) => !!r.summary && Array.isArray(r.rounds),
  );
