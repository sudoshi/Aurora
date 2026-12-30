import { useMemo } from "react";
import { useAuthStore } from "@/stores/authStore";
import { navGroups, isNavItemActive } from "./navigation";

/** The rail, palette, reference pages and deep links offer the same routes.
 * Actual access is enforced by the API. */
export function useWorkspaceNavigation() {
  const admin = useAuthStore((s) => s.isAdmin());
  const superAdmin = useAuthStore((s) => s.isSuperAdmin());
  return useMemo(() => {
    const groups = navGroups
      .filter((group) => !group.adminOnly || admin)
      .map((group) => ({ ...group, items: group.items.filter((item) => !item.superAdminOnly || superAdmin) }));
    function canOpen(route: string) {
      const path = route.toLowerCase().split(/[?#]/, 1)[0].replace(/\/$/, "") || "/";
      if (path !== "/admin" && !path.startsWith("/admin/")) return true;
      return groups.some((group) => group.adminOnly && group.items.some((item) => isNavItemActive(path, item)));
    }
    return { groups, canOpen };
  }, [admin, superAdmin]);
}
