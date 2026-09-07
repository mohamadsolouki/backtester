import {
  Activity,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  FlaskConical,
  HelpCircle,
  Import,
  LayoutDashboard,
  NotebookTabs,
  Settings,
  Shield,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  label: string;
  icon: LucideIcon;
  href: string;
};

/**
 * The app's navigation, and the single source of truth for what each route is
 * called.
 *
 * The sidebar renders these groups; the header resolves the current page title
 * from the same list. They were previously two hand-maintained maps, which had
 * already drifted - /risk and /lab existed in the sidebar but not in the
 * header's map, so both pages showed a bare "Trade Journal" as their title.
 */
export const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Plan",
    items: [
      { label: "Overview", icon: LayoutDashboard, href: "/" },
      { label: "Watchlist", icon: Activity, href: "/opportunities" },
      { label: "Playbook", icon: BookOpen, href: "/playbook" },
      { label: "Risk", icon: Shield, href: "/risk" },
    ],
  },
  {
    label: "Execute",
    items: [
      { label: "Routine", icon: ClipboardCheck, href: "/sop" },
      { label: "Journal", icon: NotebookTabs, href: "/journal" },
    ],
  },
  {
    label: "Analyze",
    items: [
      { label: "Analytics", icon: BarChart3, href: "/analytics" },
      { label: "Edge Lab", icon: Database, href: "/backtest" },
      { label: "Backtest Lab", icon: FlaskConical, href: "/lab" },
      { label: "Reports", icon: FileSpreadsheet, href: "/reports" },
    ],
  },
  {
    label: "System",
    items: [
      { label: "Import", icon: Import, href: "/import" },
      { label: "Settings", icon: Settings, href: "/settings" },
      { label: "Help", icon: HelpCircle, href: "/help" },
    ],
  },
];

const labelsByHref = new Map(
  navGroups.flatMap((group) => group.items.map((item) => [item.href, item.label])),
);

/** Page title for the header. Untranslated - callers pass it through `t`. */
export function routeLabel(pathname: string): string {
  return labelsByHref.get(pathname) ?? "Trade Journal";
}
