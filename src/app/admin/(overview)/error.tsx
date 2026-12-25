"use client";

import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function AdminDashboardError({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <main className="es-admin" data-admin-dashboard>
      <div className="adm-error-root">
        <div className="glass adm-error-card">
          <div className="adm-error-icon" aria-hidden="true">
            <AlertTriangle className="icon" />
          </div>
          <h1>Unable to load the admin dashboard</h1>
          <p>Something went wrong while loading platform data. Please try again.</p>
          <div className="adm-error-actions">
            <button type="button" className="btn btn-primary" onClick={() => retry()}>
              <RefreshCw className="icon icon-sm" aria-hidden="true" />
              Try again
            </button>
            <Link href="/" className="btn">
              Back to home
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
