// Simulated payment gateway behaviour. No real card network is contacted and
// no card number is stored: only the last four digits are kept on the payment.

export type GatewayBehavior =
  /** Normal: one webhook, the browser gets the reply. */
  | "NORMAL"
  /** The charge succeeds but the reply to the browser is lost (timeout). */
  | "DROP_RESPONSE"
  /** The gateway delivers the success webhook twice, concurrently. */
  | "DUPLICATE_WEBHOOK";

export interface TestCard {
  number: string;
  label: string;
  description: string;
  outcome: "APPROVED" | "DECLINED";
  failureCode?: string;
  behavior: GatewayBehavior;
}

export const testCards: readonly TestCard[] = [
  {
    number: "4242424242424242",
    label: "Approves",
    description: "The payment goes through.",
    outcome: "APPROVED",
    behavior: "NORMAL",
  },
  {
    number: "4000000000000002",
    label: "Declines",
    description: "The bank says no. Your seats stay held so you can retry.",
    outcome: "DECLINED",
    failureCode: "card_declined",
    behavior: "NORMAL",
  },
  {
    number: "4000000000009995",
    label: "Insufficient funds",
    description: "A different decline reason, same safe retry.",
    outcome: "DECLINED",
    failureCode: "insufficient_funds",
    behavior: "NORMAL",
  },
  {
    number: "4000000000000119",
    label: "Reply gets lost",
    description:
      "The charge succeeds but the reply never arrives. Retrying finds your order instead of charging twice.",
    outcome: "APPROVED",
    behavior: "DROP_RESPONSE",
  },
  {
    number: "4000000000000259",
    label: "Duplicate webhook",
    description:
      "The gateway confirms twice at the same moment. You still get exactly one order.",
    outcome: "APPROVED",
    behavior: "DUPLICATE_WEBHOOK",
  },
];

export const declineMessages: Record<string, string> = {
  card_declined: "Your card was declined. Try another card.",
  insufficient_funds: "Your card has insufficient funds. Try another card.",
};

export const digitsOnly = (value: string) => value.replace(/[\s-]/g, "");

export function passesLuhn(value: string): boolean {
  const digits = digitsOnly(value);
  if (!/^\d{12,19}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

export interface ChargeDecision {
  outcome: TestCard["outcome"];
  failureCode?: string;
  behavior: GatewayBehavior;
  last4: string;
}

/**
 * Decide what the simulated gateway does for a card. Unknown but well-formed
 * numbers approve, like a sandbox. Malformed numbers return null.
 */
export function decideCharge(cardNumber: string): ChargeDecision | null {
  const digits = digitsOnly(cardNumber);
  if (!passesLuhn(digits)) return null;
  const card = testCards.find((c) => c.number === digits);
  return {
    outcome: card?.outcome ?? "APPROVED",
    failureCode: card?.failureCode,
    behavior: card?.behavior ?? "NORMAL",
    last4: digits.slice(-4),
  };
}
