"use client";

import { usePathname } from "next/navigation";
import { Header } from "./header";
import { MobileNav } from "./mobile-nav";

export function AppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isAdminOverview = pathname === "/admin";

  if (isAdminOverview) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-background text-foreground transition-colors duration-200">
      <Header />
      <main className="pb-20 md:pb-0">{children}</main>
      <MobileNav />
    </div>
  );
}
