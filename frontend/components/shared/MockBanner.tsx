import { USE_MOCKS_MASTER } from "@/lib/client/api-config";

export function MockBanner() {
  if (!USE_MOCKS_MASTER) {
    return null;
  }

  return (
    <div
      role="banner"
      className="border-b border-border bg-muted/80 px-4 py-1 text-center text-[11px] font-medium text-foreground-secondary"
    >
      Mock mode — sample data only
    </div>
  );
}
