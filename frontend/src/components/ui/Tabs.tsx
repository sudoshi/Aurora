import { type KeyboardEvent, type ReactNode } from "react";
import { useActiveTabScroll } from "./useActiveTabScroll";
import { cn } from "@/lib/utils";

export interface Tab<Id extends string = string> {
  id: Id;
  label: string;
  icon?: ReactNode;
  count?: number;
}

export interface TabBarProps<Id extends string = string> {
  tabs: readonly Tab<Id>[];
  activeTab: Id;
  onTabChange: (id: Id) => void;
  className?: string;
  label?: string;
  /** For a tab group that reuses one panel, e.g. a case or a decision. */
  panelId?: string;
}

export function TabBar<Id extends string = string>({
  tabs, activeTab, onTabChange, className, label, panelId,
}: TabBarProps<Id>) {
  const strip = useActiveTabScroll(activeTab);
  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return;
    let nextIdx: number;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabs.length - 1;
    else return;

    e.preventDefault();
    onTabChange(tabs[nextIdx].id);
    strip.current?.querySelectorAll<HTMLElement>('[role="tab"]')[nextIdx]?.focus();
  };

  return (
    <div className={cn("tab-bar", className)} role="tablist" aria-label={label} ref={strip}>
      {tabs.map((tab, idx) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            id={panelId ? `${panelId}-tab-${tab.id}` : `tab-${tab.id}`}
            type="button"
            className={cn("tab-item", isActive && "active")}
            onClick={() => onTabChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            role="tab"
            aria-selected={isActive}
            aria-controls={panelId ?? `tabpanel-${tab.id}`}
            tabIndex={isActive ? 0 : -1}
          >
            {tab.icon && <span aria-hidden="true">{tab.icon}</span>}
            {tab.label}
            {tab.count != null && <span className="tab-count">{tab.count.toLocaleString()}</span>}
          </button>
        );
      })}
    </div>
  );
}

export interface TabPanelProps {
  id: string;
  active: boolean;
  children: ReactNode;
  className?: string;
}

export function TabPanel({ id, active, children, className }: TabPanelProps) {
  return (
    <div
      id={`tabpanel-${id}`}
      role="tabpanel"
      aria-labelledby={`tab-${id}`}
      className={className}
      hidden={!active}
      tabIndex={active ? 0 : -1}
    >
      {active && children}
    </div>
  );
}
