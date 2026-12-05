import { AppShell } from "@/components/shared/AppShell";
import { RoleGuard } from "@/components/shared/RoleGuard";

export default function CitizenLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppShell expectedRole="CITIZEN">
      <RoleGuard allowedRoles={["CITIZEN"]}>{children}</RoleGuard>
    </AppShell>
  );
}
