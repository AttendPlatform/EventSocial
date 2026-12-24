export default function AdminDashboardLoading() {
  return (
    <main className="min-h-screen bg-neutral-50/40 pb-20">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-6">
          <div className="animate-pulse" role="status" aria-label="Loading admin dashboard">
            <div className="h-6 w-40 rounded-full bg-neutral-200" />
            <div className="mt-4 h-8 w-56 rounded-lg bg-neutral-200" />
            <div className="mt-2 h-4 w-80 max-w-full rounded bg-neutral-100" />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-5 py-8 sm:px-6">
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5"
            >
              <div className="flex animate-pulse items-start justify-between gap-3">
                <div className="h-3 w-24 rounded bg-neutral-200" />
                <div className="h-8 w-8 rounded-xl bg-neutral-100" />
              </div>
              <div className="mt-3 h-8 w-16 animate-pulse rounded-lg bg-neutral-200" />
              <div className="mt-2 h-3 w-32 animate-pulse rounded bg-neutral-100" />
            </div>
          ))}
        </div>

        <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6 lg:col-span-2">
            <div className="animate-pulse">
              <div className="h-5 w-44 rounded bg-neutral-200" />
              <div className="mt-2 h-3 w-64 max-w-full rounded bg-neutral-100" />
              <div className="mt-8 flex h-48 items-end gap-3">
                {[45, 70, 35, 80, 55, 65].map((height, index) => (
                  <div
                    key={index}
                    className="flex-1 rounded-t-lg bg-neutral-100"
                    style={{ height: `${height}%` }}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="animate-pulse">
              <div className="h-5 w-40 rounded bg-neutral-200" />
              <div className="mt-2 h-3 w-48 rounded bg-neutral-100" />
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="h-16 rounded-xl bg-neutral-100" />
                <div className="h-16 rounded-xl bg-neutral-100" />
              </div>
              <div className="mt-5 space-y-3">
                {[0, 1, 2, 3].map((item) => (
                  <div key={item} className="h-4 rounded bg-neutral-100" />
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6 lg:col-span-2">
            <div className="animate-pulse">
              <div className="h-5 w-48 rounded bg-neutral-200" />
              <div className="mt-4 space-y-3">
                {[0, 1, 2, 3].map((item) => (
                  <div key={item} className="h-14 rounded-xl bg-neutral-100" />
                ))}
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="animate-pulse">
              <div className="h-5 w-36 rounded bg-neutral-200" />
              <div className="mt-4 space-y-2">
                {[0, 1, 2, 3].map((item) => (
                  <div key={item} className="h-16 rounded-xl bg-neutral-100" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
