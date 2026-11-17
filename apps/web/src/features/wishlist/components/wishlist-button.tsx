"use client";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { keys, useUser, useWishlist } from "@/hooks/queries";
import { dataSource, wishlistService } from "@/services";
import { routes } from "@/constants/routes";
import { cn } from "@/lib/utils";
import type { WishlistItem } from "@/types/domain";

/**
 * Save / unsave an event. In Supabase mode the wishlist belongs to an account,
 * so a signed-out visitor is sent to sign in and brought back afterwards.
 */
export function WishlistButton({
  eventId,
  eventTitle,
  variant = "icon",
  className,
}: {
  eventId: string;
  eventTitle: string;
  variant?: "icon" | "full";
  className?: string;
}) {
  const router = useRouter(),
    client = useQueryClient();
  const user = useUser();
  const needsAccount = dataSource === "supabase" && !user.data;
  const wishlist = useWishlist(!needsAccount && !user.isPending);
  const saved = !!wishlist.data?.some((item) => item.eventId === eventId);
  const toggle = useMutation({
    mutationFn: (next: boolean) =>
      next ? wishlistService.add(eventId) : wishlistService.remove(eventId),
    // Optimistic: the heart responds instantly; a failure rolls it back.
    onMutate: async (next) => {
      await client.cancelQueries({ queryKey: keys.wishlist });
      const previous = client.getQueryData<WishlistItem[]>(keys.wishlist);
      if (!next)
        client.setQueryData<WishlistItem[]>(keys.wishlist, (items) =>
          items?.filter((item) => item.eventId !== eventId),
        );
      return { previous };
    },
    onError: (_error, _next, context) =>
      client.setQueryData(keys.wishlist, context?.previous),
    onSettled: () => client.invalidateQueries({ queryKey: keys.wishlist }),
  });
  // Show the requested state while the request is in flight.
  const shown = toggle.isPending ? toggle.variables : saved;
  const label = needsAccount
    ? `Sign in to save ${eventTitle} to your wishlist`
    : shown
      ? `Remove ${eventTitle} from your wishlist`
      : `Save ${eventTitle} to your wishlist`;
  return (
    <button
      type="button"
      className={cn(
        "wishlist-toggle",
        variant === "full" && "wishlist-toggle-full",
        shown && "wishlist-toggle-saved",
        className,
      )}
      aria-label={variant === "icon" ? label : undefined}
      aria-pressed={needsAccount ? undefined : shown}
      title={label}
      disabled={toggle.isPending || user.isPending}
      onClick={(event) => {
        // Cards are links; the heart must not open the event.
        event.preventDefault();
        event.stopPropagation();
        if (needsAccount) {
          router.push(routes.loginNext(window.location.pathname));
          return;
        }
        toggle.mutate(!saved);
      }}
    >
      <Heart
        size={variant === "icon" ? 18 : 17}
        fill={shown ? "currentColor" : "none"}
        aria-hidden="true"
      />
      {variant === "full" && (
        <span>{shown ? "Saved to wishlist" : "Save to wishlist"}</span>
      )}
    </button>
  );
}
