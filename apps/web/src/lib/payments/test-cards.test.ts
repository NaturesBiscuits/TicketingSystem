import { describe, expect, it } from "vitest";
import { decideCharge, passesLuhn, testCards } from "./test-cards";

describe("simulated gateway", () => {
  it("only lists well-formed test cards", () => {
    for (const card of testCards) expect(passesLuhn(card.number)).toBe(true);
  });
  it("decides each scenario and keeps only the last four digits", () => {
    expect(decideCharge("4242 4242 4242 4242")).toEqual({
      outcome: "APPROVED",
      failureCode: undefined,
      behavior: "NORMAL",
      last4: "4242",
    });
    expect(decideCharge("4000000000000002")).toMatchObject({
      outcome: "DECLINED",
      failureCode: "card_declined",
    });
    expect(decideCharge("4000-0000-0000-0119")).toMatchObject({
      outcome: "APPROVED",
      behavior: "DROP_RESPONSE",
    });
    expect(decideCharge("4000000000000259")).toMatchObject({
      behavior: "DUPLICATE_WEBHOOK",
    });
  });
  it("rejects malformed numbers", () => {
    expect(decideCharge("4242424242424241")).toBeNull();
    expect(decideCharge("not a card")).toBeNull();
  });
});
