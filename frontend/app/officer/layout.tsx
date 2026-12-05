import { AppShell } from "@/components/shared/AppShell";
import { RoleGuard } from "@/components/shared/RoleGuard";

export default function OfficerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppShell expectedRole="OFFICER">
      <RoleGuard allowedRoles={["OFFICER"]}>{children}</RoleGuard>
    </AppShell>
  );
}
