import { describe, expect, it } from "vitest";
import { estimateWaitMinutes } from "./waiting-room";
import type { WaitingRoomState } from "@/types/domain";

const state = (position: number | null): WaitingRoomState => ({
  enabled: true,
  status: "WAITING",
  position,
  waiting: 10,
  shopping: 2,
  capacity: 2,
  windowMinutes: 5,
  admittedUntil: null,
  serverTime: "2026-11-18T00:00:00Z",
});
describe("lobby wait estimate", () => {
  it("counts batches of shoppers ahead", () => {
    expect(estimateWaitMinutes(state(1))).toBe(5);
    expect(estimateWaitMinutes(state(2))).toBe(5);
    expect(estimateWaitMinutes(state(3))).toBe(10);
  });
  it("is zero when not waiting", () => {
    expect(estimateWaitMinutes(state(null))).toBe(0);
  });
});
