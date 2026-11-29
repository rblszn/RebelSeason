import { prisma } from "@/lib/db";
import { OrderChannel, OrderStatus, Prisma } from "@prisma/client";

export const orderInclude = {
  // Never select the whole user row here: these orders are passed to client
  // components and would leak the password hash into the page payload.
  customer: { select: { id: true, name: true, email: true, phone: true } },
  items: true,
  payment: true,
  payments: true,
  cashier: { select: { name: true, email: true } },
  approvedBy: { select: { name: true, email: true } },
} satisfies Prisma.OrderInclude;

export type OrderWithRelations = Prisma.OrderGetPayload<{
  include: typeof orderInclude;
}>;

export interface GetOrdersOptions {
  limit?: number;
  skip?: number;
  status?: OrderStatus;
  customerId?: string;
  /** Website orders or shop (POS) bills. */
  channel?: OrderChannel;
  /** Matches order number, customer name/email/phone or Razorpay payment/order id. */
  search?: string;
  /** One of ORDER_STATUS_FILTERS (e.g. "CONFIRMED", "awaiting", "abandoned"). */
  statusFilter?: string;
  /** Orders placed from this moment (inclusive). */
  from?: Date;
  /** Orders placed up to this moment (inclusive). */
  to?: Date;
  orderBy?: Prisma.OrderOrderByWithRelationInput;
}

// A website order that was started but never paid for and then closed.
const ABANDONED: Prisma.OrderWhereInput = {
  status: "CANCELLED",
  channel: "ONLINE",
  OR: [{ payment: { is: null } }, { payment: { status: { in: ["UNPAID", "FAILED"] } } }],
};

/** The status choices offered in the admin Orders filter, and what each one matches. */
export const ORDER_STATUS_FILTERS: { value: string; label: string; where: Prisma.OrderWhereInput }[] = [
  { value: "awaiting", label: "Awaiting payment", where: { status: "PENDING", NOT: { payment: { status: "FAILED" } } } },
  { value: "failed", label: "Payment failed", where: { status: "PENDING", payment: { status: "FAILED" } } },
  { value: "CONFIRMED", label: "Confirmed", where: { status: "CONFIRMED" } },
  { value: "PROCESSING", label: "Processing", where: { status: "PROCESSING" } },
  { value: "SHIPPED", label: "Shipped", where: { status: "SHIPPED" } },
  { value: "DELIVERED", label: "Delivered", where: { status: "DELIVERED" } },
  { value: "CANCELLED", label: "Cancelled", where: { status: "CANCELLED", NOT: ABANDONED } },
  { value: "abandoned", label: "Abandoned (never paid)", where: ABANDONED },
];

function orderWhere(options?: GetOrdersOptions): Prisma.OrderWhereInput {
  const { status, customerId, channel, from, to } = options || {};
  const search = options?.search?.trim();
  const statusWhere = ORDER_STATUS_FILTERS.find((f) => f.value === options?.statusFilter)?.where;
  return {
    ...(status ? { status } : {}),
    ...(statusWhere ? { AND: [statusWhere] } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    ...(customerId ? { customerId } : {}),
    ...(channel ? { channel } : {}),
    ...(search
      ? {
          OR: [
            { orderNumber: { contains: search, mode: "insensitive" } },
            { customerName: { contains: search, mode: "insensitive" } },
            { customerEmail: { contains: search, mode: "insensitive" } },
            { customerPhone: { contains: search } },
            { payment: { razorpayPaymentId: { equals: search } } },
            { payment: { razorpayOrderId: { equals: search } } },
          ],
        }
      : {}),
  };
}

/**
 * Fetch all orders with customer, items, and payment details.
 */
export async function getAllOrders(
  options?: GetOrdersOptions
): Promise<OrderWithRelations[]> {
  const { limit, skip, orderBy } = options || {};

  return prisma.order.findMany({
    where: orderWhere(options),
    include: orderInclude,
    orderBy: orderBy || { createdAt: "desc" },
    ...(skip !== undefined ? { skip } : {}),
    ...(limit !== undefined ? { take: limit } : {}),
  });
}

/**
 * Get total count of orders for pagination.
 */
export async function getOrdersCount(
  options?: GetOrdersOptions
): Promise<number> {
  return prisma.order.count({
    where: orderWhere(options),
  });
}

/**
 * Fetch an order by its unique ID.
 */
export async function getOrderById(
  id: string
): Promise<OrderWithRelations | null> {
  return prisma.order.findUnique({
    where: { id },
    include: orderInclude,
  });
}

/**
 * Fetch an order by its order number (e.g., 'RS-10001').
 */
export async function getOrderByOrderNumber(
  orderNumber: string
): Promise<OrderWithRelations | null> {
  return prisma.order.findUnique({
    where: { orderNumber },
    include: orderInclude,
  });
}

/**
 * Fetch all orders placed by a specific customer.
 */
export async function getOrdersByCustomer(
  customerId: string,
  options?: { limit?: number; skip?: number }
): Promise<OrderWithRelations[]> {
  return prisma.order.findMany({
    where: { customerId },
    include: orderInclude,
    orderBy: { createdAt: "desc" },
    ...(options?.skip !== undefined ? { skip: options.skip } : {}),
    ...(options?.limit !== undefined ? { take: options.limit } : {}),
  });
}
