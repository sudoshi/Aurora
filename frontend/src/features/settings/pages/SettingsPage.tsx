import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { TabBar, TabPanel } from "@/components/ui/Tabs";
import { AbbyProfilePanel } from "@/features/abby-ai/components/AbbyProfilePanel";
import { AccountSecurityTab } from "../components/AccountSecurityTab";
import { AppearanceTab } from "../components/AppearanceTab";
import { NotificationSettings } from "../components/NotificationSettings";
import { ProfileTab } from "../components/ProfileTab";

const TABS = [
  { id: "profile", label: "Profile" },
  { id: "account", label: "Account & Security" },
  { id: "appearance", label: "Appearance" },
  { id: "abby", label: "Abby" },
  { id: "notifications", label: "Notifications" },
];

export default function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const active = TABS.find(({ id }) => id === params.get("tab"))?.id ?? "profile";

  // On a phone the tab bar scrolls, and a link can open a tab that is out of sight.
  useEffect(() => {
    document.getElementById(`tab-${active}`)?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [active]);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">These apply to your account only.</p>
        </div>
      </header>
      <TabBar tabs={TABS} activeTab={active} onTabChange={(tab) => setParams({ tab })} />
      <div className="settings-body">
        <TabPanel id="profile" active={active === "profile"}><ProfileTab /></TabPanel>
        <TabPanel id="account" active={active === "account"}><AccountSecurityTab /></TabPanel>
        <TabPanel id="appearance" active={active === "appearance"}><AppearanceTab /></TabPanel>
        <TabPanel id="abby" active={active === "abby"}><AbbyProfilePanel /></TabPanel>
        <TabPanel id="notifications" active={active === "notifications"}><NotificationSettings /></TabPanel>
      </div>
    </div>
  );
}
