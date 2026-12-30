import { useMemo } from "react";
import { useRoster } from "@/features/workspace/api";

/** Imaging rows carry only a patient number; this turns it into a name. */
export function usePatientNames(): (id: number | null | undefined) => string {
  const { data } = useRoster();
  const names = useMemo(() => new Map((data ?? []).map((p) => [p.id, `${p.last_name}, ${p.first_name}`])), [data]);
  return (id) => (id ? names.get(id) ?? `Patient ${id}` : "Not linked");
}
