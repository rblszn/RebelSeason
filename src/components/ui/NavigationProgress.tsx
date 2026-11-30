"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// Pages are built on the server when a link is opened, which can take a moment.
// Without feedback the page seems frozen and people click again. This shows a
// thin bar along the top the instant any link is clicked, and removes it when
// the new page arrives.
function ProgressBar() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const routeKey = `${pathname}?${search}`;

  const [active, setActive] = useState(false);
  const [seenKey, setSeenKey] = useState(routeKey);

  // A new route has arrived: stop the bar. (Adjusting state while rendering is
  // the supported way to react to a changed value without an effect.)
  if (routeKey !== seenKey) {
    setSeenKey(routeKey);
    setActive(false);
  }

  useEffect(() => {
    let giveUp: ReturnType<typeof setTimeout> | undefined;

    const onClick = (event: MouseEvent) => {
      if (event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const anchor = (event.target as Element | null)?.closest?.("a");
      if (!anchor || !anchor.href) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // Same page (or only a #hash change): nothing will load.
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;

      setActive(true);
      // If the navigation fails, don't leave the bar running forever.
      clearTimeout(giveUp);
      giveUp = setTimeout(() => setActive(false), 12000);
    };

    // Capture phase: the Link component cancels the browser's default click
    // before it reaches the page, so a normal (bubbling) listener would not
    // recognise these clicks as navigations.
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearTimeout(giveUp);
    };
  }, []);

  if (!active) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-1 bg-transparent" role="progressbar" aria-label="Loading page">
      <div className="nav-progress-bar h-full bg-[#db2777]" />
    </div>
  );
}

export function NavigationProgress() {
  return (
    <Suspense fallback={null}>
      <ProgressBar />
    </Suspense>
  );
}
