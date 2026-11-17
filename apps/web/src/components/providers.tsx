"use client";
import { useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useBookingStore } from "@/stores/booking.store";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 20000,
            retry: false,
            refetchOnWindowFocus: true,
          },
          mutations: { retry: false },
        },
      }),
  );
  useEffect(() => {
    const sync = () => {
      void client.invalidateQueries();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [client]);
  useEffect(() => {
    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    )
      return;
    let supabase;
    try {
      supabase = getSupabaseBrowserClient();
    } catch {
      // Auth queries/forms surface configuration errors without breaking browsing.
      return;
    }
    let currentUserId: string | null | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUserId = session?.user.id ?? null;
      if (nextUserId === currentUserId && event !== "USER_UPDATED") return;
      currentUserId = nextUserId;
      clearTimeout(timer);
      // Supabase auth callbacks run under the auth lock. Defer query work so
      // getUser() is never awaited while that lock is held.
      timer = setTimeout(() => {
        useBookingStore.getState().clear();
        void client.cancelQueries().then(() => client.resetQueries());
      }, 0);
    });
    return () => {
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
