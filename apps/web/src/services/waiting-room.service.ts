import type { WaitingRoomService } from "./contracts";
import type { WaitingRoomState } from "@/types/domain";

// The browser-only mock cannot model other fans, so it has no queue. The
// Supabase adapter (services/supabase/live.ts) implements the real lobby.
const open = (): WaitingRoomState => ({
  enabled: false,
  status: "NOT_JOINED",
  position: null,
  waiting: 0,
  shopping: 0,
  capacity: 0,
  windowMinutes: 0,
  admittedUntil: null,
  serverTime: new Date().toISOString(),
});
export const waitingRoomService: WaitingRoomService = {
  async getStatus() {
    return open();
  },
  async join() {
    return open();
  },
  async leave() {},
};
