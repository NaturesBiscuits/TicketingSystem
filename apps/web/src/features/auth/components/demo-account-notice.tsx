"use client";
import { UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DemoAccount } from "../demo-account";

export function DemoAccountNotice({
  account,
  onUse,
}: {
  account: DemoAccount;
  onUse: () => void;
}) {
  return (
    <section
      className="demo-account-notice"
      aria-labelledby="demo-account-title"
    >
      <UserRound size={22} aria-hidden="true" />
      <div>
        <h3 id="demo-account-title">Just looking around?</h3>
        <p>For sample purposes, here is a ready-made account:</p>
        <dl>
          <dt>Email</dt>
          <dd>
            <code>{account.email}</code>
          </dd>
          <dt>Password</dt>
          <dd>
            <code>{account.password}</code>
          </dd>
        </dl>
        <Button type="button" size="sm" variant="outline" onClick={onUse}>
          Fill in the sample account
        </Button>
      </div>
    </section>
  );
}
