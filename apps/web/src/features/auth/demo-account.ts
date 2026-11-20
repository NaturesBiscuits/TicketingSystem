// A shared sample login shown on the sign-in page so reviewers can try the app
// without registering. It is public on purpose: the page prints it. It is a
// confirmed CUSTOMER account created by SQL in the hosted Supabase project
// (see README → "Sample account"). Keep it a customer, never an organizer.
export type DemoAccount = { email: string; password: string };

export const demoAccount: DemoAccount = {
  email: "guest@ticketing.example",
  password: "Guest-Pass-2026!",
};
