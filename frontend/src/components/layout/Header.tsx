import { AbbyAvatar } from "@/components/ui/AbbyAvatar";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu } from "lucide-react";
import { findNavItem } from "@/config/navigation";
import { SyntheticBetaNotice } from "@/components/ui/SyntheticBetaNotice";
import { NotificationBell } from "@/features/commons/components/sidebar/NotificationBell";
import { useAbbyStore } from "@/stores/abbyStore";
import { useUiStore } from "@/stores/uiStore";
import { usePageTitle } from "./pageTitle";
import { AboutAbbyModal } from "./AboutAbbyModal";
import { UserMenu } from "./UserMenu";

export function Header() {
  const { pathname } = useLocation();
  const setMobileNavOpen = useUiStore((s) => s.setMobileNavOpen);
  const togglePanel = useAbbyStore((s) => s.togglePanel);
  const [aboutAbbyOpen, setAboutAbbyOpen] = useState(false);
  const title = usePageTitle();
  const item = findNavItem(pathname);
  const isDetail = item !== undefined && item.path !== pathname && title !== null;

  return (
    <header className="topbar">
      <button type="button" className="btn btn-ghost btn-icon btn-sm mobile-only" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation menu">
        <Menu size={18} />
      </button>
      <nav aria-label="Breadcrumb" className="min-w-0">
        <ol className="crumbs">
          {item && isDetail && (
            <li><Link to={item.path}>{item.label}</Link><span aria-hidden="true" className="ml-2">/</span></li>
          )}
          <li aria-current="page">{isDetail ? title : item?.label ?? "Aurora"}</li>
        </ol>
      </nav>
      <div className="topbar-actions">
        <SyntheticBetaNotice variant="shell" />
        <button type="button" className="btn btn-ghost btn-sm desktop-only" onClick={() => setAboutAbbyOpen(true)}>About Abby</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={togglePanel} aria-label="Ask Abby" title="Ask Abby (Ctrl+Shift+A)">
          <AbbyAvatar size={22} /><span className="desktop-only">Ask Abby</span>
        </button>
        <NotificationBell align="right" />
        <UserMenu />
      </div>
      <AboutAbbyModal open={aboutAbbyOpen} onClose={() => setAboutAbbyOpen(false)} />
    </header>
  );
}
