"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

const inputClass =
  "rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-black focus:ring-1 focus:ring-black";

/** Calendar day (YYYY-MM-DD) in Indian time, `offsetDays` from today. */
function istDay(offsetDays: number): string {
  const d = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function OrderFilters({
  channel,
  search,
  status,
  from,
  to,
  statusOptions,
  filtersActive,
  clearHref,
}: {
  channel?: string;
  search: string;
  status: string;
  from: string;
  to: string;
  statusOptions: { value: string; label: string }[];
  filtersActive: boolean;
  clearHref: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [fromDay, setFromDay] = useState(from);
  const [toDay, setToDay] = useState(to);
  const [statusValue, setStatusValue] = useState(status);
  // Bumped whenever a change should apply straight away; the effect submits after the inputs have updated.
  const [submitTick, setSubmitTick] = useState(0);

  useEffect(() => {
    if (submitTick > 0) formRef.current?.requestSubmit();
  }, [submitTick]);

  // Picking one date means "that day": the other date follows until it is changed on purpose.
  const pickFrom = (value: string) => {
    setFromDay(value);
    if (value && (!toDay || toDay < value)) setToDay(value);
    setSubmitTick((n) => n + 1);
  };
  const pickTo = (value: string) => {
    setToDay(value);
    if (value && (!fromDay || fromDay > value)) setFromDay(value);
    setSubmitTick((n) => n + 1);
  };
  const pickRange = (fromValue: string, toValue: string) => {
    setFromDay(fromValue);
    setToDay(toValue);
    setSubmitTick((n) => n + 1);
  };

  return (
    <form ref={formRef} method="get" className="space-y-3">
      {channel && <input type="hidden" name="channel" value={channel} />}
      <input
        type="search"
        name="q"
        defaultValue={search}
        placeholder="Search by order or bill number, customer name, email, phone or payment ID"
        className={`w-full ${inputClass}`}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="flex flex-col gap-1 text-xs font-medium text-gray-500">
          Status
          <select
            name="status"
            value={statusValue}
            onChange={(e) => {
              setStatusValue(e.target.value);
              setSubmitTick((n) => n + 1);
            }}
            className={`${inputClass} sm:w-56`}
          >
            <option value="">All statuses</option>
            {statusOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-gray-500">
          From date
          <input type="date" name="from" value={fromDay} onChange={(e) => pickFrom(e.target.value)} className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-gray-500">
          To date
          <input type="date" name="to" value={toDay} onChange={(e) => pickTo(e.target.value)} className={inputClass} />
        </label>
        <div className="flex gap-2">
          <button type="submit" className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-800">
            Apply
          </button>
          {filtersActive && (
            <Link href={clearHref} className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
              Clear
            </Link>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
        <span>Quick pick:</span>
        <button type="button" onClick={() => pickRange(istDay(0), istDay(0))} className="rounded-full border border-gray-300 px-3 py-1 font-medium text-gray-700 hover:bg-gray-50">
          Today
        </button>
        <button type="button" onClick={() => pickRange(istDay(-1), istDay(-1))} className="rounded-full border border-gray-300 px-3 py-1 font-medium text-gray-700 hover:bg-gray-50">
          Yesterday
        </button>
        <button type="button" onClick={() => pickRange(istDay(-6), istDay(0))} className="rounded-full border border-gray-300 px-3 py-1 font-medium text-gray-700 hover:bg-gray-50">
          Last 7 days
        </button>
        <button type="button" onClick={() => pickRange(istDay(-29), istDay(0))} className="rounded-full border border-gray-300 px-3 py-1 font-medium text-gray-700 hover:bg-gray-50">
          Last 30 days
        </button>
      </div>
    </form>
  );
}
