import { getAllOrders, getOrdersCount, ORDER_STATUS_FILTERS } from "@/lib/dal/orders";
import { Pagination } from "@/components/ui/Pagination";
import Link from "next/link";
import { closeAbandonedOrders } from "@/lib/abandoned-orders";
import { paymentIssue } from "@/lib/order-status";
import { ClickableRow } from "@/components/ui/ClickableRow";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Orders | Admin",
};

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | undefined }> }) {
  const resolvedParams = await searchParams;
  const page = Math.max(1, parseInt(resolvedParams.page || "1", 10) || 1);
  const search = (resolvedParams.q || "").trim().slice(0, 100);
  // Website orders, shop bills (POS) or both.
  const channel = resolvedParams.channel === "online" ? "ONLINE" : resolvedParams.channel === "shop" ? "POS" : undefined;
  const statusFilter = ORDER_STATUS_FILTERS.some((f) => f.value === resolvedParams.status) ? (resolvedParams.status as string) : "";

  // Dates are picked as calendar days in Indian time (the shop's day), not UTC.
  const parseDay = (value: string | undefined, endOfDay: boolean): Date | undefined => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    const d = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+05:30`);
    return Number.isNaN(d.getTime()) ? undefined : d;
  };
  let fromDay = /^\d{4}-\d{2}-\d{2}$/.test(resolvedParams.from ?? "") ? (resolvedParams.from as string) : "";
  let toDay = /^\d{4}-\d{2}-\d{2}$/.test(resolvedParams.to ?? "") ? (resolvedParams.to as string) : "";
  if (fromDay && toDay && fromDay > toDay) [fromDay, toDay] = [toDay, fromDay];
  const fromDate = parseDay(fromDay, false);
  const toDate = parseDay(toDay, true);
  const filtersActive = Boolean(search || statusFilter || fromDay || toDay);

  // Keeps the current search/filters when switching tabs or opening an order, so Back returns here.
  const buildQuery = (overrides: Record<string, string | number | undefined> = {}) => {
    const base: Record<string, string | number | undefined> = {
      channel: resolvedParams.channel,
      q: search,
      status: statusFilter,
      from: fromDay,
      to: toDay,
      page: page > 1 ? page : undefined,
      ...overrides,
    };
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(base)) {
      if (value !== undefined && value !== "") params.set(key, String(value));
    }
    return params.toString();
  };
  const currentQuery = buildQuery();
  const formatDay = (value: Date | string) =>
    new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Kolkata" });

  const limit = 10;
  const skip = (page - 1) * limit;

  // Tidy up unpaid orders older than a day before listing (a daily cron job does this too).
  await closeAbandonedOrders().catch((e) => console.error("closeAbandonedOrders failed:", e));

  const [orders, total] = await Promise.all([
    getAllOrders({ skip, limit, search, channel, statusFilter, from: fromDate, to: toDate }),
    getOrdersCount({ search, channel, statusFilter, from: fromDate, to: toDate })
  ]);
  const totalPages = Math.ceil(total / limit);

  const getStatusColor = (status: string) => {
    switch (status) {
      case "PENDING":
        return "bg-yellow-50 text-yellow-700 ring-yellow-600/20";
      case "PROCESSING":
        return "bg-blue-50 text-blue-700 ring-blue-700/10";
      case "SHIPPED":
        return "bg-indigo-50 text-indigo-700 ring-indigo-700/10";
      case "DELIVERED":
        return "bg-green-50 text-green-700 ring-green-600/20";
      case "CANCELLED":
        return "bg-red-50 text-red-700 ring-red-600/10";
      default:
        return "bg-gray-50 text-gray-600 ring-gray-500/10";
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">Orders</h1>
      </div>

      <div className="flex gap-1 border-b border-gray-200">
        {([
          ["", "All"],
          ["online", "Website"],
          ["shop", "Shop"],
        ] as const).map(([value, label]) => {
          const active = (resolvedParams.channel ?? "") === value;
          const query = buildQuery({ channel: value, page: undefined });
          const href = `/admin/orders${query ? `?${query}` : ""}`;
          return (
            <Link
              key={value}
              href={href}
              className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${active ? "border-gray-900 text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"}`}
            >
              {label}
            </Link>
          );
        })}
      </div>

      <form method="get" className="space-y-3">
        {resolvedParams.channel && <input type="hidden" name="channel" value={resolvedParams.channel} />}
        <input
          type="search"
          name="q"
          defaultValue={search}
          placeholder="Search by order or bill number, customer name, email, phone or payment ID"
          className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-black focus:ring-1 focus:ring-black"
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <label className="flex flex-col gap-1 text-xs font-medium text-gray-500">
            Status
            <select name="status" defaultValue={statusFilter} className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-black focus:ring-1 focus:ring-black sm:w-56">
              <option value="">All statuses</option>
              {ORDER_STATUS_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-gray-500">
            From date
            <input type="date" name="from" defaultValue={fromDay} max={toDay || undefined} className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-black focus:ring-1 focus:ring-black" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-gray-500">
            To date
            <input type="date" name="to" defaultValue={toDay} min={fromDay || undefined} className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-black focus:ring-1 focus:ring-black" />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-800">
              Apply
            </button>
            {filtersActive && (
              <Link
                href={resolvedParams.channel ? `/admin/orders?channel=${resolvedParams.channel}` : "/admin/orders"}
                className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Clear
              </Link>
            )}
          </div>
        </div>
      </form>
      {filtersActive && (
        <p className="text-sm text-gray-500">
          {total} {total === 1 ? "order" : "orders"}
          {search && <> matching &ldquo;{search}&rdquo;</>}
          {statusFilter && <> · {ORDER_STATUS_FILTERS.find((f) => f.value === statusFilter)?.label}</>}
          {fromDay && toDay ? <> · {formatDay(fromDate!)} to {formatDay(toDate!)}</> : fromDay ? <> · from {formatDay(fromDate!)}</> : toDay ? <> · up to {formatDay(toDate!)}</> : null}
        </p>
      )}

      <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Order</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Customer</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Total</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {orders.map((order) => (
                <ClickableRow key={order.id} className="hover:bg-gray-50">
                  <td className="whitespace-nowrap px-6 py-4">
                    <Link href={`/admin/orders/${order.id}${currentQuery ? `?from=${encodeURIComponent(currentQuery)}` : ""}`} className="font-mono text-sm font-medium text-gray-900 hover:underline" data-row-link>
                      {order.orderNumber}
                    </Link>
                    {order.channel === "POS" && (
                      <span className="ml-2 rounded-full bg-gray-900 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white">Shop</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4">
                    <div className="text-sm text-gray-500">
                      {formatDay(order.createdAt)}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4">
                    <div className="text-sm text-gray-900">{order.customerName}</div>
                    <div className="text-sm text-gray-500">{order.customerEmail || order.customerPhone}</div>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4">
                    <div className="text-sm font-medium text-gray-900">
                      ₹{order.total.toLocaleString('en-IN')}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4">
                    {(() => {
                      const issue = order.channel === "ONLINE" ? paymentIssue(order.status, order.payment?.status) : null;
                      return (
                        <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset ${issue ? issue.adminClass : getStatusColor(order.status)}`}>
                          {issue ? issue.label : order.status}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-right text-sm font-medium">
                    <Link
                      href={`/admin/orders/${order.id}${currentQuery ? `?from=${encodeURIComponent(currentQuery)}` : ""}`}
                      className="text-black hover:underline"
                    >
                      View
                    </Link>
                  </td>
                </ClickableRow>
              ))}
            </tbody>
          </table>
          {orders.length === 0 && (
            <div className="p-6 text-center text-sm text-gray-500">
              {search ? "No orders match your search." : "No orders found."}
            </div>
          )}
        </div>
        {totalPages > 1 && (
          <div className="p-4 border-t border-gray-200">
            <Pagination totalPages={totalPages} currentPage={page} />
          </div>
        )}
      </div>
    </div>
  );
}


