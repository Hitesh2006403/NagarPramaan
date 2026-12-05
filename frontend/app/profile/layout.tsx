import { AppShell } from "@/components/shared/AppShell";
import { RoleGuard } from "@/components/shared/RoleGuard";

export default function ProfileLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppShell>
      <RoleGuard allowedRoles={["CITIZEN", "CONTRACTOR", "OFFICER", "ADMIN"]}>
        {children}
      </RoleGuard>
    </AppShell>
  );
}
