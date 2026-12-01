"use client";

import { useEffect, useState } from "react";

/**
 * Registers the service worker (production only) and shows a banner while the device is
 * offline, so people understand why checks can't run instead of seeing a spinner forever.
 */
export function ConnectionStatus() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(navigator.onLine);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Without a service worker the app still works online; nothing to tell the user.
      });
    }

    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  if (online) return null;
  return (
    <div role="status" className="bg-ink px-4 py-2 text-center text-sm font-semibold text-white">
      You&apos;re offline. You can read saved pages, but checks need an internet connection.
    </div>
  );
}
