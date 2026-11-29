"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { TABLET_COOKIE, TABLET_MEDIA } from "@/lib/tablet";

const hasCookie = () => document.cookie.split("; ").includes(`${TABLET_COOKIE}=1`);

/**
 * Tells the server in a cookie whether this screen is one to plan on, and again whenever
 * that changes: an iPad's window made narrow beside another app stops being one. Where the
 * page was drawn for the other kind of screen it is read once more: one hop, the first time
 * a large screen opens the app and when its window changes.
 */
export function TabletWatch() {
  const router = useRouter();
  useEffect(() => {
    const tablet = window.matchMedia(TABLET_MEDIA);
    const tell = () => {
      const had = hasCookie();
      document.cookie = tablet.matches
        ? `${TABLET_COOKIE}=1; path=/; max-age=31536000; samesite=lax`
        : `${TABLET_COOKIE}=; path=/; max-age=0; samesite=lax`;
      // Only once the cookie says so: where the browser keeps none, nothing is asked again.
      if (had !== tablet.matches && hasCookie() === tablet.matches) router.refresh();
    };
    tell();
    tablet.addEventListener("change", tell);
    return () => tablet.removeEventListener("change", tell);
  }, [router]);
  return null;
}
