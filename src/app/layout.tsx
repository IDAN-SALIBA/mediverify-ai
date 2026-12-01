import type { Metadata, Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ConnectionStatus } from "@/components/app/connection-status";
import { EMERGENCY_NOTICE, SITE_DISCLAIMER } from "@/content/disclaimers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "MediVerify AI: check your medicine before you take it",
    template: "%s · MediVerify AI",
  },
  description:
    "Spot warning signs of fake medicines in Nigeria. Photograph the packaging and check the NAFDAC details in seconds.",
  applicationName: "MediVerify AI",
  icons: {
    icon: [{ url: "/favicon.png", type: "image/png", sizes: "48x48" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "MediVerify", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b5cad",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-NG">
      <body className="min-h-dvh antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:rounded focus:bg-surface focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <ConnectionStatus />
        <header className="border-b border-line bg-surface">
          <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
            <Link href="/" className="text-lg font-bold text-brand-strong">
              MediVerify AI
            </Link>
            <nav aria-label="Main" className="flex flex-wrap gap-x-4 gap-y-1">
              <Link href="/check" className="text-base font-semibold text-brand underline-offset-4 hover:underline">
                Check
              </Link>
              <Link href="/nafdac" className="text-base font-semibold text-brand underline-offset-4 hover:underline">
                NAFDAC no.
              </Link>
              <Link href="/lookup" className="text-base font-semibold text-brand underline-offset-4 hover:underline">
                Drug info
              </Link>
            </nav>
          </div>
        </header>

        <main id="main" className="mx-auto max-w-2xl px-4 py-6">
          {children}
        </main>

        <footer className="border-t border-line bg-surface">
          <div className="mx-auto max-w-2xl space-y-2 px-4 py-5 text-sm text-ink-muted">
            <p>{SITE_DISCLAIMER}</p>
            <p className="font-semibold text-ink">{EMERGENCY_NOTICE}</p>
            <p>
              <Link href="/privacy" className="font-semibold text-brand underline underline-offset-4">
                Privacy and how this works
              </Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
