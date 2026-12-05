import { AppShell } from "@/components/shared/AppShell";
import { RoleGuard } from "@/components/shared/RoleGuard";

export default function ContractorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppShell expectedRole="CONTRACTOR">
      <RoleGuard allowedRoles={["CONTRACTOR"]}>{children}</RoleGuard>
    </AppShell>
  );
}
