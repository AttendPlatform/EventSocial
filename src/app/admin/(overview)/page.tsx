import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { PlatformAdminError, requirePlatformAdmin } from "@/lib/auth/admin";
import { getAdminDashboardOverview } from "@/services/admin-dashboard.service";
import { AdminDashboardOverview } from "@/components/admin";

export const metadata: Metadata = {
  title: "Admin Overview | EventSocial",
  description:
    "Monitor platform users, events, campaigns, participation and recent event activity.",
};

export default async function AdminDashboardPage() {
  try {
    await requirePlatformAdmin();
  } catch (error) {
    if (error instanceof PlatformAdminError && error.statusCode === 401) {
      redirect("/login?next=/admin");
    }

    return (
      <main className="mx-auto max-w-2xl px-5 py-20 text-center">
        <div className="rounded-3xl border border-neutral-200 bg-white p-10 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-serif text-2xl font-bold text-neutral-950">
            Platform admin access required
          </h1>
          <p className="mt-2 text-sm text-neutral-500">
            Your account does not have platform administrator permissions for this dashboard.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex rounded-full bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-800"
          >
            Back to home
          </Link>
        </div>
      </main>
    );
  }

  const overview = await getAdminDashboardOverview();

  return <AdminDashboardOverview data={overview} />;
}
