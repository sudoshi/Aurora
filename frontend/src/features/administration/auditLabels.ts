import { humanize } from "@/lib/dates";

/** Actions the server writes to the audit log. */
export const AUDIT_ACTIONS: Record<string, string> = {
  login: "Signed in",
  logout: "Signed out",
  password_changed: "Changed password",
  password_reset: "Reset password",
  account_activated: "Activated an account",
  account_deactivated: "Deactivated an account",
  "phi.access": "Viewed records",
  "phi.write": "Changed records",
  api_access: "Used a feature",
};

export const actionLabel = (action: string) => AUDIT_ACTIONS[action] ?? humanize(action.replace(/\./g, " "));

export const featureLabel = (feature: string) => {
  const [area, page] = feature.split(".");
  return page ? `${humanize(area)}: ${humanize(page).toLowerCase()}` : humanize(area);
};
