import type { CheckInService } from "@/services/contracts";
import type { CheckInResult, CheckInSummary } from "@/types/domain";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { toAPIError } from "./errors";

const db = () => getSupabaseBrowserClient();

// Door staff. The database redeems a pass with one conditional UPDATE, so two
// gates scanning the same code at the same instant get exactly one ADMITTED.
export const supabaseCheckInService: CheckInService = {
  async scan(eventId, code, gate) {
    const { data, error } = await db().rpc("check_in_ticket", {
      p_event_id: eventId,
      p_code: code.trim(),
      p_gate: gate,
    });
    if (error) throw toAPIError(error);
    return data as CheckInResult;
  },
  async getSummary(eventId) {
    const { data, error } = await db().rpc("event_check_in_summary", {
      p_event_id: eventId,
    });
    if (error) throw toAPIError(error);
    const row = data as CheckInSummary;
    return {
      issued: Number(row.issued),
      checkedIn: Number(row.checkedIn),
      refused: Number(row.refused),
      recent: row.recent ?? [],
    };
  },
};
