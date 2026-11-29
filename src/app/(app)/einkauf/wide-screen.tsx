"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PANES_COOKIE, PANES_MEDIA } from "@/lib/wide-screen";

const hasCookie = () => document.cookie.split("; ").includes(`${PANES_COOKIE}=1`);

/**
 * Tells the server in a cookie whether the screen is wide enough for the notes to lie beside
 * the open one, and again whenever that changes: an iPad turned upright stops asking for
 * them. Where the page was drawn without knowing it and would be drawn otherwise on a wide
 * screen (`ask`), it is read once more, the first time only: one hop.
 */
export function WideScreen({ ask }: { ask: boolean }) {
  const router = useRouter();
  useEffect(() => {
    const wide = window.matchMedia(PANES_MEDIA);
    const tell = () => {
      const had = hasCookie();
      document.cookie = wide.matches
        ? `${PANES_COOKIE}=1; path=/; max-age=31536000; samesite=lax`
        : `${PANES_COOKIE}=; path=/; max-age=0; samesite=lax`;
      // Only once the cookie is there: where the browser keeps none, nothing is asked again.
      if (ask && wide.matches && !had && hasCookie()) router.refresh();
    };
    tell();
    wide.addEventListener("change", tell);
    return () => wide.removeEventListener("change", tell);
  }, [ask, router]);
  return null;
}
