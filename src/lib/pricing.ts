// Shared by the browser and the server so both compute shipping identically.
// The server is always the source of truth for what a customer is charged.

export const FREE_SHIPPING_THRESHOLD = 2000;
// Shipping is charged per item (units, not cart lines): the first item costs
// SHIPPING_BASE_FEE, each additional item adds SHIPPING_EXTRA_ITEM_FEE, and the
// charge never goes above SHIPPING_MAX_FEE.
export const SHIPPING_BASE_FEE = 80;
export const SHIPPING_EXTRA_ITEM_FEE = 30;
export const SHIPPING_MAX_FEE = 150;
export const MAX_QTY_PER_LINE = 10;

// Customers in Udaipur can collect their order from the store for free, or have it
// delivered for one flat fee however many items they buy.
export const UDAIPUR_DELIVERY_FEE = 60;

export type DeliveryMethod = "DELIVERY" | "PICKUP";

/** True when the city a customer typed is Udaipur ("Udaipur", "udaipur ", "Udaipur, Rajasthan"). */
export function isUdaipur(city: string | null | undefined): boolean {
  return /^\s*udaipur\b/i.test(city ?? "");
}

/** What a website order pays for getting to the customer, from where it goes and how. */
export function shippingForOrder(params: {
  subtotal: number;
  itemCount: number;
  city: string | null | undefined;
  method: DeliveryMethod;
}): number {
  const { subtotal, itemCount, city, method } = params;
  if (itemCount < 1) return 0;
  if (isUdaipur(city)) {
    if (method === "PICKUP") return 0;
    return subtotal > FREE_SHIPPING_THRESHOLD ? 0 : UDAIPUR_DELIVERY_FEE;
  }
  return shippingFor(subtotal, itemCount);
}

export function shippingFor(subtotal: number, itemCount: number): number {
  if (itemCount < 1 || subtotal > FREE_SHIPPING_THRESHOLD) return 0;
  const fee = SHIPPING_BASE_FEE + (itemCount - 1) * SHIPPING_EXTRA_ITEM_FEE;
  return Math.min(fee, SHIPPING_MAX_FEE);
}
