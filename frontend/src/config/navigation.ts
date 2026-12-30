import {
  Activity, BellRing, BookOpen, Briefcase, Calendar, CalendarDays, CheckCircle2, Cpu, Dna, FlaskConical,
  Fingerprint, KeyRound, LayoutGrid, MessageSquare, Microscope, ScanLine, ScrollText, Settings,
  ShieldCheck, Sparkles, Sunrise, Users, UsersRound, type LucideIcon,
} from "lucide-react";

/** Live counts shown beside navigation items. */
export type NavCount = "sessions" | "votes" | "alerts" | "odysseys";

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** What the destination is for; shown in the command palette. */
  hint: string;
  keywords?: string;
  count?: NavCount;
  /** Other path prefixes that belong to this destination. */
  owns?: string[];
  /** Match the path exactly, because another item lives beneath it. */
  exact?: boolean;
  superAdminOnly?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
  adminOnly?: boolean;
}

export const navGroups: NavGroup[] = [
  {
    label: "Work",
    items: [
      { path: "/", label: "Today", icon: Sunrise, exact: true, hint: "Sessions, votes, tasks and every patient at a glance", keywords: "home dashboard overview" },
      { path: "/profiles", label: "Patients", icon: Users, hint: "Roster and longitudinal records", keywords: "profile person timeline labs notes chart" },
      { path: "/calendar", label: "Calendar", icon: CalendarDays, hint: "Teaching, research and other dates outside board sessions", keywords: "events schedule meetings conference" },
      { path: "/commons", label: "Commons", icon: MessageSquare, hint: "Channels, messages, wiki and announcements", keywords: "chat discussion wiki" },
    ],
  },
  {
    label: "Case review",
    items: [
      { path: "/cases", label: "Cases", icon: Briefcase, hint: "Clinical questions prepared for a board", keywords: "tumor board surgical heart team mdt" },
      { path: "/sessions", label: "Sessions", icon: Calendar, count: "sessions", hint: "Scheduled and live board meetings", keywords: "meeting tumor board agenda" },
      { path: "/decisions", label: "Decisions", icon: CheckCircle2, count: "votes", hint: "Recommendations, votes and follow-up", keywords: "vote recommendation follow-up" },
    ],
  },
  {
    label: "Evidence",
    items: [
      { path: "/genomics", label: "Genomics", icon: Dna, exact: true, owns: ["/genomics/uploads"], hint: "Variants, uploads, ClinVar and criteria", keywords: "vcf maf clinvar acmg" },
      { path: "/genomics/analysis", label: "Variant analysis", icon: FlaskConical, hint: "Survival by mutation and treatment matrix", keywords: "kaplan meier survival cohort" },
      { path: "/genomics/tumor-board", label: "Molecular board", icon: Microscope, hint: "Molecular evidence summary for one patient", keywords: "molecular tumor board evidence" },
      { path: "/kb-alerts", label: "Reanalysis alerts", icon: BellRing, count: "alerts", hint: "Variants whose classification changed", keywords: "clinvar clingen reclassification" },
      { path: "/imaging", label: "Imaging", icon: ScanLine, hint: "Studies, measurements and response", keywords: "dicom ohif ct mr recist radiomics" },
      { path: "/rare-disease", label: "Rare disease", icon: Activity, owns: ["/odysseys"], count: "odysseys", hint: "Diagnostic odysseys, HPO phenotypes and matching", keywords: "odyssey hpo phenopacket matchmaker" },
      { path: "/similarity", label: "Similar patients", icon: Fingerprint, hint: "Patients like this one, and what happened to them", keywords: "fingerprint cohort twin outcome" },
      { path: "/copilot", label: "Copilot", icon: Cpu, hint: "Guidelines, trials, interactions and drafting", keywords: "ai trials guidelines drug interactions prognosis" },
    ],
  },
  {
    label: "Reference",
    items: [
      { path: "/capabilities", label: "Capabilities", icon: LayoutGrid, hint: "Everything Aurora can do, with a way in", keywords: "features index help" },
      { path: "/handbook", label: "Handbook", icon: BookOpen, hint: "Methods, limits and instructions", keywords: "documentation manual methods references" },
    ],
  },
  {
    label: "Administration",
    adminOnly: true,
    items: [
      { path: "/admin", label: "Admin overview", icon: Settings, exact: true, hint: "Administration home", keywords: "admin dashboard" },
      { path: "/admin/users", label: "Users", icon: UsersRound, hint: "Accounts and access" },
      { path: "/admin/roles", label: "Roles and permissions", icon: ShieldCheck, superAdminOnly: true, hint: "Permission matrix" },
      { path: "/admin/user-audit", label: "Audit log", icon: ScrollText, hint: "Who did what, and when" },
      { path: "/admin/auth-providers", label: "Sign-in providers", icon: KeyRound, superAdminOnly: true, hint: "Single sign-on configuration", keywords: "authentication oidc sso" },
      { path: "/admin/ai-providers", label: "AI providers", icon: Sparkles, superAdminOnly: true, hint: "Model endpoints and limits" },
      { path: "/admin/system-health", label: "System health", icon: Activity, hint: "Service status" },
    ],
  },
];

export const settingsItem: NavItem = {
  path: "/settings", label: "Settings", icon: Settings, hint: "Profile, password, appearance and notifications",
  keywords: "preferences account security theme",
};

function under(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isNavItemActive(pathname: string, item: NavItem): boolean {
  if (item.owns?.some((prefix) => under(pathname, prefix))) return true;
  return item.exact ? pathname === item.path : under(pathname, item.path);
}

export function findNavItem(pathname: string): NavItem | undefined {
  return [...navGroups.flatMap((group) => group.items), settingsItem]
    .find((item) => isNavItemActive(pathname, item));
}
