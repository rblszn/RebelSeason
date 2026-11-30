// Placeholder shapes shown the instant a page is opened, while the real page is
// still being built on the server. They keep the layout steady so nothing jumps.

function Block({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-black/10 ${className}`} />;
}

export function PageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-12 sm:px-6 lg:px-8" role="status" aria-label="Loading">
      <Block className="mx-auto mb-4 h-9 w-56" />
      <Block className="mx-auto mb-12 h-4 w-80 max-w-full" />
      <div className="space-y-4">
        <Block className="h-5 w-full" />
        <Block className="h-5 w-11/12" />
        <Block className="h-5 w-10/12" />
        <Block className="h-5 w-9/12" />
      </div>
    </div>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-12 sm:px-6 lg:px-8" role="status" aria-label="Loading products">
      <Block className="mb-3 h-9 w-48" />
      <Block className="mb-10 h-4 w-72 max-w-full" />
      <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: count }).map((_, i) => (
          <div key={i}>
            <Block className="mb-4 aspect-[3/4] w-full" />
            <Block className="mx-auto mb-2 h-4 w-3/4" />
            <Block className="mx-auto h-4 w-1/3" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProductDetailSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 lg:px-8" role="status" aria-label="Loading product">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
        <Block className="aspect-[3/4] w-full" />
        <div className="space-y-5">
          <Block className="h-9 w-3/4" />
          <Block className="h-6 w-1/4" />
          <Block className="h-4 w-full" />
          <Block className="h-4 w-11/12" />
          <div className="flex gap-3 pt-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Block key={i} className="h-12 w-14" />
            ))}
          </div>
          <Block className="mt-6 h-14 w-full" />
          <Block className="h-14 w-full" />
        </div>
      </div>
    </div>
  );
}

export function AdminTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-6" role="status" aria-label="Loading">
      <div className="flex items-center justify-between">
        <Block className="h-8 w-40" />
        <Block className="h-9 w-28" />
      </div>
      <Block className="h-10 w-full" />
      <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <div className="space-y-4">
          {Array.from({ length: rows }).map((_, i) => (
            <Block key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
