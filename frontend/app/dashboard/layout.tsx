import { AppShell } from "@/components/shared/AppShell";
import { RoleGuard } from "@/components/shared/RoleGuard";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppShell expectedRole="ADMIN">
      <RoleGuard allowedRoles={["OFFICER", "ADMIN"]}>{children}</RoleGuard>
    </AppShell>
  );
}
