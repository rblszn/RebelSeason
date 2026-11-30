"use client";

import type { ReactNode } from "react";

/**
 * A table row that opens its main link when clicked anywhere, so people don't have to aim at
 * a small link. The main link inside the row must carry the data-row-link attribute.
 *
 * This replaces the "stretched link" CSS trick, which depends on the browser treating a table
 * row as the box an absolutely positioned link is measured against. Not every browser does,
 * and where they don't, the link of the LAST row spreads over the whole page and swallows
 * clicks meant for other buttons.
 */
export function ClickableRow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <tr
      className={`cursor-pointer ${className}`}
      onClick={(event) => {
        const target = event.target as HTMLElement;
        // Real links, buttons and form controls keep their own behaviour.
        if (target.closest("a, button, input, select, textarea, label")) return;
        // Don't navigate when the person was selecting text to copy it.
        if (window.getSelection()?.toString()) return;
        event.currentTarget.querySelector<HTMLAnchorElement>("a[data-row-link]")?.click();
      }}
    >
      {children}
    </tr>
  );
}
