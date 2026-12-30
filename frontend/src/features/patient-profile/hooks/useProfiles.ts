import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fetchPatients,
  fetchPatientProfile,
  fetchPatientStats,
  searchPatients,
  fetchPatientNotes,
  type FetchPatientProfileOptions,
} from "../api/profileApi";
import type { PatientProfileSection } from "../types/profile";

export function usePatients(page = 1, perPage = 50) {
  return useQuery({
    queryKey: ["patients", { page, perPage }],
    queryFn: () => fetchPatients(page, perPage),
    staleTime: 60_000,
  });
}

export function usePatientProfile(
  patientId: number | null,
  sections?: readonly PatientProfileSection[],
  options?: FetchPatientProfileOptions,
) {
  const sectionsKey = sections && sections.length > 0 ? sections.join(",") : "full";
  const eventLimitKey = options?.eventLimit ?? "all";
  const recordsOnlyKey = options?.recordsOnly === false ? "raw" : "records_only";
  return useQuery({
    queryKey: ["patient-profile", patientId, sectionsKey, eventLimitKey, recordsOnlyKey],
    queryFn: () => fetchPatientProfile(patientId!, sections, options),
    // An inconsistent response must never supply a header, recent-patient
    // entry, chart, export or assistant context for the requested record.
    select: (profile) => {
      if (profile.patient?.id !== patientId) throw new Error("The patient record does not match the requested ID.");
      return profile;
    },
    enabled: patientId != null && Number.isSafeInteger(patientId) && patientId > 0,
  });
}

export function usePatientStats(patientId: number | null) {
  return useQuery({
    queryKey: ["patient-stats", patientId],
    queryFn: () => fetchPatientStats(patientId!),
    enabled: patientId != null && patientId > 0,
    staleTime: 60_000,
  });
}

export function usePatientSearch(query: string) {
  const [debouncedQuery, setDebouncedQuery] = useState(query);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 350);
    return () => clearTimeout(timer);
  }, [query]);

  const search = useQuery({
    queryKey: ["patient-search", debouncedQuery],
    queryFn: () => searchPatients(debouncedQuery),
    enabled: debouncedQuery.trim().length >= 1,
    staleTime: 30_000,
  });
  // Until the pause in typing ends, the data still answers the previous words.
  return { ...search, isStale: debouncedQuery !== query };
}

export function usePatientNotes(patientId: number | null, page = 1, perPage = 50) {
  return useQuery({
    queryKey: ["patient-notes", patientId, { page, perPage }],
    queryFn: () => fetchPatientNotes(patientId!, page, perPage),
    enabled: patientId != null && patientId > 0,
  });
}
