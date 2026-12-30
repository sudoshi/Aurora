import { useAuthStore } from "@/stores/authStore";
import type { ClinicalCase } from "../types/case";

/** True for a team member with the observer role, unless they administer the workspace. */
export function useIsObserver(clinicalCase: ClinicalCase | undefined): boolean {
  const userId = useAuthStore((state) => state.user?.id);
  const isAdmin = useAuthStore((state) => state.isAdmin());
  return !isAdmin && (clinicalCase?.team_members ?? []).some((member) => member.user_id === userId && member.role === "observer");
}
