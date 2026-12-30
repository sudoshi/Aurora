import { useCallback, useMemo } from "react";
import { useRoster } from "@/features/workspace/api";

/** Names for patient ids that arrive without one. */
export function usePatientNames(): (id: number) => string {
  const { data } = useRoster();
  const names = useMemo(() => new Map((data ?? []).map((p) => [p.id, `${p.first_name} ${p.last_name}`])), [data]);
  return useCallback((id) => names.get(id) ?? `Patient ${id}`, [names]);
}
