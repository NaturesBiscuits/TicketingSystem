"use client";
import { useCallback, useRef } from "react";

// A synchronous guard closes the gap before React renders a pending mutation.
export function useExclusiveAction() {
  const busy = useRef(false);
  return useCallback(async (action: () => Promise<unknown>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await action();
    } finally {
      busy.current = false;
    }
  }, []);
}
