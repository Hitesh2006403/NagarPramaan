import type { Role } from "@/lib/client/contract";

export interface RoleTheme {
  role: Role;
  portalName: string;
  portalTagline: string;
  heroBg: string;
  heroBorder: string;
  heroPill: string;
  primaryBg: string;
  primaryHover: string;
  accentText: string;
  softBg: string;
  softBorder: string;
  badgeClasses: string;
  navActiveClasses: string;
  leftStripeClass: string;
  capabilities: string[];
}

export const ROLE_THEMES: Record<Role, RoleTheme> = {
  CITIZEN: {
    role: "CITIZEN",
    portalName: "Citizen Service Portal",
    portalTagline: "Report civic issues with live geo-tagged photos and track verified repairs.",
    heroBg: "bg-[#1E3A8A]",
    heroBorder: "border-[#1D4ED8]/30",
    heroPill: "bg-white/15 text-white",
    primaryBg: "bg-[#1D4ED8]",
    primaryHover: "hover:bg-[#1E40AF]",
    accentText: "text-[#1D4ED8]",
    softBg: "bg-[#EFF6FF]",
    softBorder: "border-[#BFDBFE]",
    badgeClasses: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]",
    navActiveClasses: "bg-[#EFF6FF] text-[#1E40AF] border-l-2 border-[#1D4ED8]",
    leftStripeClass: "border-l-4 border-l-[#1D4ED8]",
    capabilities: [
      "Capture live geo-tagged camera reports",
      "Track repair progress & SHA-256 audit chain",
      "Confirm or contest completed ward repairs",
    ],
  },
  CONTRACTOR: {
    role: "CONTRACTOR",
    portalName: "Contractor Field Portal",
    portalTagline: "Execute assigned ward repairs with verified BEFORE and AFTER camera evidence.",
    heroBg: "bg-[#1E293B]",
    heroBorder: "border-[#D97706]/30",
    heroPill: "bg-[#D97706]/20 text-[#FDE68A]",
    primaryBg: "bg-[#B45309]",
    primaryHover: "hover:bg-[#92400E]",
    accentText: "text-[#B45309]",
    softBg: "bg-[#FFFBEB]",
    softBorder: "border-[#FDE68A]",
    badgeClasses: "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]",
    navActiveClasses: "bg-[#FFFBEB] text-[#92400E] border-l-2 border-[#B45309]",
    leftStripeClass: "border-l-4 border-l-[#D97706]",
    capabilities: [
      "Receive dispatched municipal repair orders",
      "Capture live GPS-tagged BEFORE & AFTER photos",
      "Priority queue alerts for reopened rework jobs",
    ],
  },
  OFFICER: {
    role: "OFFICER",
    portalName: "Ward Officer Inspection Desk",
    portalTagline: "Assign ward repairs, inspect photographic evidence, and issue accountable closures.",
    heroBg: "bg-[#134E4A]",
    heroBorder: "border-[#0F766E]/30",
    heroPill: "bg-white/15 text-[#CCFBF1]",
    primaryBg: "bg-[#0F766E]",
    primaryHover: "hover:bg-[#115E59]",
    accentText: "text-[#0F766E]",
    softBg: "bg-[#F0FDFA]",
    softBorder: "border-[#99F6E4]",
    badgeClasses: "border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]",
    navActiveClasses: "bg-[#F0FDFA] text-[#0F766E] border-l-2 border-[#0F766E]",
    leftStripeClass: "border-l-4 border-l-[#0F766E]",
    capabilities: [
      "Dispatch approved contractors inside your ward",
      "Review GPS distance, hashes, AI notes & citizen replies",
      "Record binding closure or rework decisions to audit log",
    ],
  },
  ADMIN: {
    role: "ADMIN",
    portalName: "System Governance Console",
    portalTagline: "Manage municipal wards, role authorizations, and platform accountability metrics.",
    heroBg: "bg-[#0F172A]",
    heroBorder: "border-slate-700",
    heroPill: "bg-slate-800 text-slate-200",
    primaryBg: "bg-[#1E293B]",
    primaryHover: "hover:bg-[#0F172A]",
    accentText: "text-slate-800",
    softBg: "bg-slate-100",
    softBorder: "border-slate-300",
    badgeClasses: "border-slate-300 bg-slate-100 text-slate-800",
    navActiveClasses: "bg-slate-100 text-slate-900 border-l-2 border-slate-800",
    leftStripeClass: "border-l-4 border-l-slate-700",
    capabilities: [
      "Create and allocate official municipal wards",
      "Grant or revoke privileged Ward Officer & Contractor access",
      "Monitor cross-ward verified closure accountability",
    ],
  },
};
