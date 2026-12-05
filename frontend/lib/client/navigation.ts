import type { Role } from "@/lib/client/contract";

export interface NavItem {
  label: string;
  href: string;
  icon: "home" | "plus" | "clipboard" | "wrench" | "barChart" | "shield" | "user";
}

export const ROLE_HOME_ROUTE: Record<Role, string> = {
  CITIZEN: "/citizen/dashboard",
  CONTRACTOR: "/contractor/dashboard",
  OFFICER: "/officer/dashboard",
  ADMIN: "/admin",
};

export const ROLE_LOGIN_ROUTE: Record<Role, string> = {
  CITIZEN: "/login?role=CITIZEN",
  CONTRACTOR: "/login?role=CONTRACTOR",
  OFFICER: "/login?role=OFFICER",
  ADMIN: "/login/admin",
};

export const ROLE_LABELS: Record<Role, string> = {
  CITIZEN: "Citizen",
  CONTRACTOR: "Contractor",
  OFFICER: "Ward Officer",
  ADMIN: "Admin",
};

export const ROLE_NAV_ITEMS: Record<Role, NavItem[]> = {
  CITIZEN: [
    { label: "My Complaints", href: "/citizen/dashboard", icon: "home" },
    { label: "Report Issue", href: "/citizen/report", icon: "plus" },
    { label: "Profile", href: "/profile", icon: "user" },
  ],
  CONTRACTOR: [
    { label: "Assigned Jobs", href: "/contractor/dashboard", icon: "wrench" },
    { label: "Profile", href: "/profile", icon: "user" },
  ],
  OFFICER: [
    { label: "Ward Queue", href: "/officer/dashboard", icon: "clipboard" },
    { label: "Accountability", href: "/dashboard", icon: "barChart" },
    { label: "Profile", href: "/profile", icon: "user" },
  ],
  ADMIN: [
    { label: "Admin Panel", href: "/admin", icon: "shield" },
    { label: "Accountability", href: "/dashboard", icon: "barChart" },
    { label: "Profile", href: "/profile", icon: "user" },
  ],
};
