import { Hero } from "@/components/home/Hero";
import { HeroBanners } from "@/components/home/HeroBanners";
import { DailyDrop } from "@/components/home/DailyDrop";
import { HomeCarousel } from "@/components/home/HomeCarousel";
import { ShopByCategory } from "@/components/home/ShopByCategory";
import { TrendingProducts } from "@/components/home/TrendingProducts";
import { NewArrivalsProducts } from "@/components/home/NewArrivalsProducts";
import { OurProducts } from "@/components/home/OurProducts";
import { ReelsCarousel } from "@/components/home/ReelsCarousel";
import { Testimonials } from "@/components/home/Testimonials";
import { getHomePageData } from "@/lib/dal/catalog";
import { activeHeroBanners } from "@/lib/hero-banners";

// Served from cache and refreshed at most once a minute, so the Daily Drop section
// appears (and rolls over into New Arrivals) right on schedule.
export const revalidate = 60;

export default async function HomePage() {
  const { drop, newArrivals, trending, categories, settings } = await getHomePageData();
  // Banners replace the default hero only while switched on in the admin panel and at least one is set.
  const banners = activeHeroBanners(settings);

  return (
    <>
      {banners.length > 0 ? <HeroBanners banners={banners} /> : <Hero />}
      <DailyDrop drop={drop} />
      <NewArrivalsProducts products={newArrivals} />
      <ShopByCategory categories={categories} />
      <TrendingProducts products={trending} />
      <OurProducts products={newArrivals} />
      <HomeCarousel />
      <ReelsCarousel settings={settings} />
      <Testimonials settings={settings} />
    </>
  );
}
