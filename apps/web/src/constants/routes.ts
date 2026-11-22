export const routes = {
  home: "/",
  events: "/events",
  venues: "/venues",
  login: "/login",
  register: "/register",
  verifyEmail: "/verify-email",
  recovery: "/forgot-password",
  profile: "/profile",
  tickets: "/my-tickets",
  orders: "/orders",
  dashboard: "/organizer/dashboard",
  organizerEvents: "/organizer/events",
  organizerVenues: "/organizer/venues",
  analytics: "/organizer/analytics",
  checkIn: "/organizer/check-in",
  lab: "/lab",
  labGroups: "/lab/groups",
  event: (id: string) => `/events/${encodeURIComponent(id)}`,
  queue: (id: string) => `/events/${encodeURIComponent(id)}/queue`,
  loginNext: (next: string) => `/login?next=${encodeURIComponent(next)}`,
  checkout: (id: string) => `/checkout/${encodeURIComponent(id)}`,
  confirmation: (id: string) =>
    `/orders/${encodeURIComponent(id)}/confirmation`,
  editEvent: (id: string) => `/organizer/events/${encodeURIComponent(id)}/edit`,
  createEvent: "/organizer/events/new",
} as const;
/** Only same-site relative paths may be used as post-login destinations. */
export const safeNext = (value: string | undefined | null) =>
  value &&
  value.startsWith("/") &&
  !value.startsWith("//") &&
  !value.includes("\\")
    ? value
    : undefined;
