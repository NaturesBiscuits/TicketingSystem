import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { CookieOptions } from "@supabase/ssr";

const mocks = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  exchange: vi.fn(),
  verify: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: mocks.createServerClient,
}));
vi.mock("./config", () => ({
  getSupabaseConfig: () => ({
    url: "https://example.supabase.co",
    key: "sb_publishable_test",
  }),
}));

import { GET as callback } from "@/app/auth/callback/route";
import { GET as confirm } from "@/app/auth/confirm/route";

type CookieAdapter = {
  getAll(): { name: string; value: string }[];
  setAll(
    cookies: { name: string; value: string; options: CookieOptions }[],
    headers: Record<string, string>,
  ): void;
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.createServerClient.mockImplementation(
    (_url, _key, options: { cookies: CookieAdapter }) => {
      const complete = async () => {
        options.cookies.setAll(
          [
            {
              name: "test-session",
              value: "test-only-token",
              options: { path: "/", sameSite: "lax" },
            },
          ],
          {
            "Cache-Control": "private, no-store",
            Pragma: "no-cache",
          },
        );
        return { error: null };
      };
      mocks.exchange.mockImplementation(complete);
      mocks.verify.mockImplementation(complete);
      return {
        auth: {
          exchangeCodeForSession: mocks.exchange,
          verifyOtp: mocks.verify,
        },
      };
    },
  );
});

describe("authentication email callbacks", () => {
  it("keeps the exchanged session cookies and cache headers on the final redirect", async () => {
    const response = await callback(
      new NextRequest("http://localhost/auth/callback?code=test-code"),
    );
    expect(mocks.exchange).toHaveBeenCalledWith("test-code");
    expect(response.headers.get("location")).toBe("http://localhost/profile");
    expect(response.cookies.get("test-session")?.value).toBe("test-only-token");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
  });

  it("allows the password-reset destination and rejects external redirects", async () => {
    const recovery = await callback(
      new NextRequest(
        "http://localhost/auth/callback?code=test-code&next=/reset-password",
      ),
    );
    expect(recovery.headers.get("location")).toBe(
      "http://localhost/reset-password",
    );
    const external = await callback(
      new NextRequest(
        "http://localhost/auth/callback?code=test-code&next=https://evil.example",
      ),
    );
    expect(external.headers.get("location")).toBe("http://localhost/profile");
  });

  it("supports recovery token hashes without putting the token in the redirect", async () => {
    const response = await confirm(
      new NextRequest(
        "http://localhost/auth/confirm?token_hash=test-hash&type=recovery",
      ),
    );
    expect(mocks.verify).toHaveBeenCalledWith({
      token_hash: "test-hash",
      type: "recovery",
    });
    expect(response.headers.get("location")).toBe(
      "http://localhost/reset-password",
    );
    expect(response.cookies.get("test-session")).toBeDefined();
  });

  it("rejects unsupported token types without contacting Supabase", async () => {
    const response = await confirm(
      new NextRequest(
        "http://localhost/auth/confirm?token_hash=test-hash&type=unknown",
      ),
    );
    expect(mocks.createServerClient).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "http://localhost/login?error=auth_link",
    );
  });

  it("redirects expired code exchanges to a useful error without backend details", async () => {
    mocks.createServerClient.mockReturnValue({
      auth: {
        exchangeCodeForSession: vi.fn().mockResolvedValue({
          error: { message: "Token expired: test-only" },
        }),
      },
    });
    const response = await callback(
      new NextRequest("http://localhost/auth/callback?code=expired-code"),
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost/login?error=auth_link",
    );
  });
});
