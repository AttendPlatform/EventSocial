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
      <main className="es-admin" data-admin-dashboard>
        <div className="adm-error-root">
          <div className="glass adm-error-card">
            <div className="adm-error-icon" aria-hidden="true">
              <ShieldAlert className="icon" />
            </div>
            <h1>Platform admin access required</h1>
            <p>
              Your account does not have platform administrator permissions for this
              dashboard.
            </p>
            <div className="adm-error-actions">
              <Link href="/" className="btn btn-primary">
                Back to home
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const overview = await getAdminDashboardOverview();

  return <AdminDashboardOverview data={overview} />;
}
