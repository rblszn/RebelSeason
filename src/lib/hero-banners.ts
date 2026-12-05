// Home page banners that can replace the default hero section.
//
// Stored in the existing key/value `settings` table:
//   hero_banners          JSON array of HeroBanner
//   hero_banners_enabled  "true" | "false"
//
// This file is shared by the admin page (client) and the storefront (server), so it
// must stay free of server-only imports.

export interface HeroBanner {
  id: string;
  /** Wide image shown from the md breakpoint (768px) up. */
  desktop: string;
  /** Tall image shown on phones. */
  mobile: string;
  /** Optional internal path ("/products") or http(s) URL the banner opens. */
  link: string;
  /** Optional description for screen readers. */
  alt: string;
}

export const MAX_HERO_BANNERS = 8;

/** Recommended artwork sizes, shown in the admin panel. */
export const BANNER_SPEC = {
  desktop: { label: "Desktop", width: 1920, height: 800, minWidth: 1200 },
  mobile: { label: "Mobile", width: 1080, height: 1350, minWidth: 600 },
} as const;

export type BannerSlot = keyof typeof BANNER_SPEC;

function secureUrl(value: unknown): string {
  return typeof value === "string" && /^https:\/\/\S+$/.test(value.trim()) ? value.trim() : "";
}

/** Returns the link when it is safe to render as an href, otherwise "". */
export function safeBannerLink(link: unknown): string {
  if (typeof link !== "string") return "";
  const value = link.trim();
  if (value.startsWith("/") && !value.startsWith("//") && !/\s/.test(value)) return value;
  if (/^https?:\/\/\S+$/i.test(value)) return value;
  return "";
}

/**
 * Reads the stored banners. Anything malformed is dropped rather than throwing, so a
 * bad value can never break the home page. A banner with only one of the two images
 * uses that image for both screen sizes.
 */
export function parseHeroBanners(raw: string | undefined | null): HeroBanner[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const banners: HeroBanner[] = [];
  parsed.slice(0, MAX_HERO_BANNERS).forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const record = item as Record<string, unknown>;
    const desktop = secureUrl(record.desktop);
    const mobile = secureUrl(record.mobile);
    if (!desktop && !mobile) return;
    banners.push({
      id: typeof record.id === "string" && record.id ? record.id : `banner-${index}`,
      desktop: desktop || mobile,
      mobile: mobile || desktop,
      link: safeBannerLink(record.link),
      alt: typeof record.alt === "string" ? record.alt.trim().slice(0, 200) : "",
    });
  });
  return banners;
}

/** The banners to show on the home page, or [] when the default hero should be used. */
export function activeHeroBanners(settings: Record<string, string> | undefined | null): HeroBanner[] {
  if (settings?.hero_banners_enabled !== "true") return [];
  return parseHeroBanners(settings.hero_banners);
}
