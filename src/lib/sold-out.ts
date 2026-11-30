import type { Db } from "@/lib/db";

/** A product that has been sold out this long is no longer shown in the shop lists. */
export const SOLD_OUT_HIDE_AFTER_HOURS = 48;

/**
 * Keeps products.soldOutAt in step with stock: stamped with the time a product
 * ran out (stock of a product, or of all its sizes, is zero), and cleared when
 * it is back in stock. The shop lists use it to put sold-out pieces last and to
 * stop showing them 48 hours later. Cheap (a few hundred rows), so it simply
 * runs after anything that changes stock.
 */
export async function syncSoldOutTimes(db: Db): Promise<void> {
  await db.$executeRaw`
    UPDATE "products" AS p
    SET "soldOutAt" = NOW()
    WHERE p."soldOutAt" IS NULL
      AND (CASE WHEN p."hasVariants"
                THEN COALESCE((SELECT SUM(v.stock) FROM "product_variants" v WHERE v."productId" = p.id), 0)
                ELSE p.stock END) <= 0`;
  await db.$executeRaw`
    UPDATE "products" AS p
    SET "soldOutAt" = NULL
    WHERE p."soldOutAt" IS NOT NULL
      AND (CASE WHEN p."hasVariants"
                THEN COALESCE((SELECT SUM(v.stock) FROM "product_variants" v WHERE v."productId" = p.id), 0)
                ELSE p.stock END) > 0`;
}
