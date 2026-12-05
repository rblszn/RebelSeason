"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cldImage, cldSrcSet } from "@/lib/images";
import type { HeroBanner } from "@/lib/hero-banners";

const AUTOPLAY_MS = 5000;

// Replaces the default hero when the admin turns banners on. Swipeable on phones
// (native scroll-snap), arrows and dots on desktop, auto-advances when there is
// more than one banner. Phones and desktops each download only their own image.
export function HeroBanners({ banners }: { banners: HeroBanner[] }) {
  const stripRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(0);
  const pausedRef = useRef(false);
  const [active, setActive] = useState(0);
  // Furthest slide shown so far. Images are only requested up to one slide beyond it, so a
  // visitor who leaves after the first banner never downloads the rest (Cloudinary bandwidth).
  const [reached, setReached] = useState(0);
  // The slide after the current one is fetched once the visitor has stayed ~2.5s or touched
  // the carousel, a little before autoplay needs it.
  const [warm, setWarm] = useState(false);
  const many = banners.length > 1;

  useEffect(() => {
    if (!many) return;
    const timer = window.setTimeout(() => setWarm(true), 2500);
    return () => window.clearTimeout(timer);
  }, [many]);

  const goTo = useCallback(
    (index: number) => {
      const strip = stripRef.current;
      if (!strip) return;
      const next = ((index % banners.length) + banners.length) % banners.length;
      // Neighbouring slides glide; bigger jumps (wrapping round, or a far dot) cut straight
      // there instead of sweeping back across every banner.
      const adjacent = Math.abs(next - activeRef.current) <= 1;
      strip.scrollTo({ left: next * strip.clientWidth, behavior: adjacent ? "smooth" : "auto" });
      activeRef.current = next;
      setActive(next);
      setReached((r) => Math.max(r, next));
    },
    [banners.length]
  );

  const handleScroll = () => {
    const strip = stripRef.current;
    if (!strip || strip.clientWidth === 0) return;
    const index = Math.min(banners.length - 1, Math.max(0, Math.round(strip.scrollLeft / strip.clientWidth)));
    if (index !== activeRef.current) {
      activeRef.current = index;
      setActive(index);
      setReached((r) => Math.max(r, index));
    }
  };

  useEffect(() => {
    if (!many) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (pausedRef.current || document.hidden) return;
      goTo(activeRef.current + 1);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [many, goTo]);

  // Keep the current slide in place when the window is resized or rotated.
  useEffect(() => {
    const onResize = () => {
      const strip = stripRef.current;
      if (strip) strip.scrollTo({ left: activeRef.current * strip.clientWidth });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <section
      className="relative w-full overflow-hidden bg-secondary"
      aria-roledescription={many ? "carousel" : undefined}
      aria-label={many ? "Featured banners" : undefined}
      onMouseEnter={() => {
        pausedRef.current = true;
        setWarm(true);
      }}
      onMouseLeave={() => (pausedRef.current = false)}
      onTouchStart={() => {
        pausedRef.current = true;
        setWarm(true);
      }}
      onTouchEnd={() => (pausedRef.current = false)}
      onFocus={() => {
        pausedRef.current = true;
        setWarm(true);
      }}
      onBlur={() => (pausedRef.current = false)}
    >
      <div
        ref={stripRef}
        onScroll={many ? handleScroll : undefined}
        className="flex w-full overflow-x-auto snap-x snap-mandatory hide-scrollbar overscroll-x-contain"
      >
        {banners.map((banner, i) => {
          const first = i === 0;
          // Only slides already seen (or about to be) request their image.
          const show = i <= reached || (i === reached + 1 && warm);
          const picture = !show ? null : (
            <picture>
              {/* From 768px up the wide image; below that the <img> (mobile) is used. */}
              <source
                media="(min-width: 768px)"
                srcSet={cldSrcSet(banner.desktop, [1200, 1600]) ?? banner.desktop}
                sizes="100vw"
              />
              <img
                src={cldImage(banner.mobile, 800)}
                srcSet={cldSrcSet(banner.mobile, [600, 800, 1200])}
                sizes="100vw"
                alt={banner.alt}
                loading="eager"
                fetchPriority={first ? "high" : "low"}
                decoding="async"
                draggable={false}
                className="absolute inset-0 h-full w-full object-cover"
              />
            </picture>
          );
          const frame = "relative block w-full aspect-[4/5] md:aspect-[12/5] md:max-h-[850px]";
          const external = /^https?:\/\//i.test(banner.link);
          return (
            <div
              key={banner.id}
              className="relative w-full shrink-0 snap-center"
              role={many ? "group" : undefined}
              aria-roledescription={many ? "slide" : undefined}
              aria-label={many ? `${i + 1} of ${banners.length}` : undefined}
            >
              {!show || !banner.link ? (
                <div className={frame}>{picture}</div>
              ) : external ? (
                <a href={banner.link} target="_blank" rel="noopener noreferrer" className={frame}>
                  {picture}
                </a>
              ) : (
                <Link prefetch={false} href={banner.link} className={frame}>
                  {picture}
                </Link>
              )}
            </div>
          );
        })}
      </div>

      {many && (
        <>
          <button
            type="button"
            onClick={() => goTo(active - 1)}
            aria-label="Previous banner"
            className="absolute left-4 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 text-foreground shadow-sm backdrop-blur-sm transition-colors hover:bg-white md:flex"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => goTo(active + 1)}
            aria-label="Next banner"
            className="absolute right-4 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 text-foreground shadow-sm backdrop-blur-sm transition-colors hover:bg-white md:flex"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <div className="absolute inset-x-0 bottom-4 flex justify-center gap-2">
            {banners.map((banner, i) => (
              <button
                key={banner.id}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Go to banner ${i + 1}`}
                aria-current={i === active}
                className={`h-2 rounded-full transition-all ${i === active ? "w-6 bg-white" : "w-2 bg-white/50"}`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
