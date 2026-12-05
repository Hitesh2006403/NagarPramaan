import { AppShell } from "@/components/shared/AppShell";
import { RoleGuard } from "@/components/shared/RoleGuard";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppShell expectedRole="ADMIN">
      <RoleGuard allowedRoles={["ADMIN"]}>{children}</RoleGuard>
    </AppShell>
  );
}
