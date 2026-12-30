import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { BriefcaseMedical, CircleHelp, Moon, Search, Sun, Sunrise, Users } from "lucide-react";
import { AbbyAvatar } from "@/components/ui/AbbyAvatar";
import { SyntheticBetaNotice } from "@/components/ui/SyntheticBetaNotice";
import { NotificationBell } from "@/features/commons/components/sidebar/NotificationBell";
import { useAbbyStore } from "@/stores/abbyStore";
import { useUiStore } from "@/stores/uiStore";
import { pageContext } from "./pageTitle";
import { AboutAbbyModal } from "./AboutAbbyModal";
import { UserMenu } from "./UserMenu";

// These always open an explicit list. Never assume a previous patient is current.
const destinations = [
  { path: "/", label: "Today", icon: Sunrise },
  { path: "/profiles", label: "Patients", icon: Users },
  { path: "/cases", label: "Cases", icon: BriefcaseMedical },
];

export function Header() {
  const { pathname } = useLocation();
  const { setCommandPaletteOpen, theme, toggleTheme } = useUiStore();
  const togglePanel = useAbbyStore((s) => s.togglePanel);
  const panelOpen = useAbbyStore((s) => s.panelOpen);
  const [aboutAbbyOpen, setAboutAbbyOpen] = useState(false);
  const { item, detail, title } = pageContext(pathname);
  const themeLabel = theme === "night" ? "Switch to Day" : "Switch to Night";

  return (
    <header className="topbar neo-surface">
      <Link to="/" className="nav-brand" aria-label="Aurora home">
        <img src="/image/aurora.svg" alt="" width="34" height="34" />
        <span>Aurora</span>
      </Link>
      <nav className="tier-switcher" aria-label="Quick access">
        {destinations.map(({ path, label, icon: Icon }) => (
          <Link key={path} to={path} aria-current={item?.path === path ? (pathname === path ? "page" : "location") : undefined}>
            <Icon size={15} aria-hidden="true" /> {label}
          </Link>
        ))}
      </nav>
      <nav aria-label="Breadcrumb" className="topbar-context">
        <ol className="crumbs">
          {item && detail && (
            <li><Link to={item.path}>{item.label}</Link><span aria-hidden="true" className="ml-2">/</span></li>
          )}
          <li aria-current="page">{detail ?? title}</li>
        </ol>
      </nav>
      <SyntheticBetaNotice variant="shell" />
      <div className="topbar-actions">
        <button type="button" className="nav-search" aria-description="Find patients, cases and pages"
          onClick={() => setCommandPaletteOpen(true)} aria-keyshortcuts="Control+k Meta+k" title="Search (Ctrl+K)">
          <Search size={16} aria-hidden="true" /><span>Search</span>{" "}<kbd>Ctrl K</kbd>
        </button>
        <button type="button" className="btn btn-icon btn-ghost about-abby" aria-label="About Abby" title="About Abby" onClick={() => setAboutAbbyOpen(true)}>
          <CircleHelp size={17} />
        </button>
        <button type="button" className="btn ask-abby" onClick={togglePanel} aria-expanded={panelOpen} aria-label="Ask Abby" title="Ask Abby (Ctrl+Shift+A)" aria-keyshortcuts="Control+Shift+a Meta+Shift+a">
          <AbbyAvatar size={22} /><span>Ask Abby</span>
        </button>
        <button type="button" className="btn btn-icon" onClick={toggleTheme} title={themeLabel} aria-label={themeLabel}>
          {theme === "night" ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <NotificationBell align="right" />
        <UserMenu />
      </div>
      <AboutAbbyModal open={aboutAbbyOpen} onClose={() => setAboutAbbyOpen(false)} />
    </header>
  );
}
