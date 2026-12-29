import { useRef, type KeyboardEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { User, Shield, Bell, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProfileTab } from "../components/ProfileTab";
import { AccountSecurityTab } from "../components/AccountSecurityTab";
import { NotificationSettings } from "../components/NotificationSettings";

const TABS = [
  { key: "profile", label: "Profile", icon: User },
  { key: "account", label: "Account & Security", icon: Shield },
  { key: "notifications", label: "Notifications", icon: Bell },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export default function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab") as TabKey | null;
  const activeTab: TabKey = TABS.some((t) => t.key === rawTab) ? (rawTab as TabKey) : "profile";
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleTabChange = (tab: TabKey) => {
    setSearchParams({ tab });
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      handleTabChange(TABS[nextIdx].key);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-[#2DD4BF]/10">
          <Settings size={20} className="text-[#2DD4BF]" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-[#E8ECF4]">Settings</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Manage your profile, security, and preferences
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-[#1C1C48]">
        <div className="flex gap-1" role="tablist" aria-label="Settings sections">
          {TABS.map(({ key, label, icon: Icon }, idx) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`settings-tab-${key}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`settings-panel-${key}`}
                tabIndex={active ? 0 : -1}
                onClick={() => handleTabChange(key)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={cn(
                  "inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors",
                  active
                    ? "border-[#2DD4BF] text-[#2DD4BF]"
                    : "border-transparent text-[var(--text-muted)] hover:text-[#E8ECF4] hover:border-[#1C1C48]",
                )}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div
        id={`settings-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`settings-tab-${activeTab}`}
        className="py-2"
      >
        {activeTab === "profile" && <ProfileTab />}
        {activeTab === "account" && <AccountSecurityTab />}
        {activeTab === "notifications" && <NotificationSettings />}
      </div>
    </div>
  );
}
