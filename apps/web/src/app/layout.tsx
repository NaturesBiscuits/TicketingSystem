import type { Metadata } from "next";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "./globals.css";
import { Providers } from "@/components/providers";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { HoldReminder } from "@/features/reservations/components/hold-reminder";
import { themeScript } from "@/components/layout/theme";
export const metadata: Metadata = {
  title: { default: "Ticketing — Be there.", template: "%s | Ticketing" },
  description:
    "Discover live events, choose your seats, and find your next moment. A frontend ticketing demonstration.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      data-theme="light"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        {/* Sets the theme before the first paint (no flash): the saved
            choice, else the system setting. See components/layout/theme.ts. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>
          <a className="skip-link" href="#main">
            Skip to content
          </a>
          <Header />
          <main id="main">{children}</main>
          <Footer />
          <HoldReminder />
        </Providers>
      </body>
    </html>
  );
}
