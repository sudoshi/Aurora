import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchPatientEventsPage,
  PROFILE_EVENT_PAGE_LIMIT,
} from "../api/profileApi";
import type {
  ClinicalDomain,
  ClinicalEvent,
  EventPageMeta,
  PatientProfile,
} from "../types/profile";
import { sortEventsByStartDateDesc } from "../utils/visitGrouping";

export const ALL_EVENT_DOMAINS: readonly ClinicalDomain[] = [
  "condition",
  "medication",
  "procedure",
  "measurement",
  "observation",
  "visit",
];

export const DOMAIN_LABELS: Record<ClinicalDomain, { plural: string; singular: string }> = {
  condition: { plural: "Conditions", singular: "condition" },
  medication: { plural: "Medications", singular: "medication" },
  procedure: { plural: "Procedures", singular: "procedure" },
  measurement: { plural: "Measurements", singular: "measurement" },
  observation: { plural: "Observations", singular: "observation" },
  visit: { plural: "Visits", singular: "visit" },
};

const DOMAIN_PROFILE_KEY: Record<
  ClinicalDomain,
  "conditions" | "medications" | "procedures" | "measurements" | "observations" | "visits"
> = {
  condition: "conditions",
  medication: "medications",
  procedure: "procedures",
  measurement: "measurements",
  observation: "observations",
  visit: "visits",
};

export interface DomainPageStatus {
  domain: ClinicalDomain;
  loaded: number;
  total: number;
  hasMore: boolean;
  canLoadMore: boolean;
  isPartial: boolean;
  nextCursor: string | null;
  isLoading: boolean;
  error: string | null;
}

interface PatientPaginationState {
  patientId: number | null;
  extraEvents: Partial<Record<ClinicalDomain, ClinicalEvent[]>>;
  metaOverrides: Partial<Record<ClinicalDomain, EventPageMeta>>;
  loadingDomains: Partial<Record<ClinicalDomain, boolean>>;
  domainErrors: Partial<Record<ClinicalDomain, string | null>>;
}

function emptyPaginationState(patientId: number | null): PatientPaginationState {
  return {
    patientId,
    extraEvents: {},
    metaOverrides: {},
    loadingDomains: {},
    domainErrors: {},
  };
}

function dedupeEvents(base: ClinicalEvent[], extra: ClinicalEvent[]): ClinicalEvent[] {
  if (extra.length === 0) return base;
  const seen = new Set<string>();
  const result: ClinicalEvent[] = [];
  for (const e of base) {
    const key = `${e.domain}:${e.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(e);
    }
  }
  for (const e of extra) {
    const key = `${e.domain}:${e.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(e);
    }
  }
  return result;
}

export function usePatientEventPages(
  patientId: number | null,
  profile: PatientProfile | undefined,
  pageLimit = PROFILE_EVENT_PAGE_LIMIT,
) {
  const [state, setState] = useState<PatientPaginationState>(() =>
    emptyPaginationState(patientId),
  );
  const activePatientRef = useRef<number | null>(patientId);

  useEffect(() => {
    activePatientRef.current = patientId;
  }, [patientId]);

  // Scope pagination state strictly to the current patient so switching patients resets immediately
  const scopedState =
    state.patientId === patientId ? state : emptyPaginationState(patientId);

  const byDomain = useMemo(() => {
    const map = {} as Record<ClinicalDomain, ClinicalEvent[]>;
    for (const domain of ALL_EVENT_DOMAINS) {
      const profileKey = DOMAIN_PROFILE_KEY[domain];
      const base = profile?.[profileKey] ?? [];
      const extra = scopedState.extraEvents[domain] ?? [];
      map[domain] = dedupeEvents(base, extra);
    }
    return map;
  }, [profile, scopedState.extraEvents]);

  const domainStatus = useMemo(() => {
    const map = {} as Record<ClinicalDomain, DomainPageStatus>;
    for (const domain of ALL_EVENT_DOMAINS) {
      const loaded = byDomain[domain].length;
      const meta = scopedState.metaOverrides[domain] ?? profile?.event_pages?.[domain];
      const total = meta ? Math.max(meta.total, loaded) : loaded;
      const hasMore = Boolean(meta?.has_more);
      const nextCursor = meta?.next_cursor ?? null;
      const canLoadMore = hasMore && Boolean(nextCursor);
      const isPartial = hasMore || loaded < total;
      map[domain] = {
        domain,
        loaded,
        total,
        hasMore,
        canLoadMore,
        isPartial,
        nextCursor,
        isLoading: Boolean(scopedState.loadingDomains[domain]),
        error: scopedState.domainErrors[domain] ?? null,
      };
    }
    return map;
  }, [
    byDomain,
    profile?.event_pages,
    scopedState.metaOverrides,
    scopedState.loadingDomains,
    scopedState.domainErrors,
  ]);

  const allEvents = useMemo(() => {
    if (!profile) return [];
    return sortEventsByStartDateDesc([
      ...byDomain.condition,
      ...byDomain.medication,
      ...byDomain.procedure,
      ...byDomain.measurement,
      ...byDomain.observation,
      ...byDomain.visit,
    ]);
  }, [profile, byDomain]);

  const mergedProfile = useMemo<PatientProfile | undefined>(() => {
    if (!profile) return undefined;
    return {
      ...profile,
      conditions: byDomain.condition,
      medications: byDomain.medication,
      procedures: byDomain.procedure,
      measurements: byDomain.measurement,
      observations: byDomain.observation,
      visits: byDomain.visit,
    };
  }, [profile, byDomain]);

  const totalLoadedCount = useMemo(
    () => ALL_EVENT_DOMAINS.reduce((sum, d) => sum + domainStatus[d].loaded, 0),
    [domainStatus],
  );

  const totalServerCount = useMemo(
    () => ALL_EVENT_DOMAINS.reduce((sum, d) => sum + domainStatus[d].total, 0),
    [domainStatus],
  );

  const hasAnyPartial = useMemo(
    () => ALL_EVENT_DOMAINS.some((d) => domainStatus[d].isPartial),
    [domainStatus],
  );

  const supportsServerPagedEvents = Boolean(profile?.event_pages);

  const loadOlderForDomain = useCallback(
    async (domain: ClinicalDomain) => {
      if (patientId == null) return;
      const status = domainStatus[domain];
      if (!status.canLoadMore || !status.nextCursor || status.isLoading) return;

      const requestedPatientId = patientId;
      const cursor = status.nextCursor;

      setState((prev) => {
        const current =
          prev.patientId === requestedPatientId
            ? prev
            : emptyPaginationState(requestedPatientId);
        return {
          ...current,
          loadingDomains: { ...current.loadingDomains, [domain]: true },
          domainErrors: { ...current.domainErrors, [domain]: null },
        };
      });

      try {
        const page = await fetchPatientEventsPage(
          requestedPatientId,
          domain,
          cursor,
          pageLimit,
        );
        if (activePatientRef.current !== requestedPatientId) return;

        setState((prev) => {
          const current =
            prev.patientId === requestedPatientId
              ? prev
              : emptyPaginationState(requestedPatientId);
          const prevExtra = current.extraEvents[domain] ?? [];
          return {
            ...current,
            extraEvents: {
              ...current.extraEvents,
              [domain]: dedupeEvents(prevExtra, page.data),
            },
            metaOverrides: {
              ...current.metaOverrides,
              [domain]: page.meta,
            },
            loadingDomains: { ...current.loadingDomains, [domain]: false },
            domainErrors: { ...current.domainErrors, [domain]: null },
          };
        });
      } catch {
        if (activePatientRef.current !== requestedPatientId) return;
        setState((prev) => {
          const current =
            prev.patientId === requestedPatientId
              ? prev
              : emptyPaginationState(requestedPatientId);
          return {
            ...current,
            loadingDomains: { ...current.loadingDomains, [domain]: false },
            domainErrors: {
              ...current.domainErrors,
              [domain]: `Unable to load older ${DOMAIN_LABELS[domain].plural.toLowerCase()}. Please try again.`,
            },
          };
        });
      }
    },
    [patientId, domainStatus, pageLimit],
  );

  const loadOlderForDomains = useCallback(
    async (domains: readonly ClinicalDomain[]) => {
      const loadable = domains.filter(
        (d) => domainStatus[d].canLoadMore && !domainStatus[d].isLoading,
      );
      if (loadable.length === 0) return;
      await Promise.all(loadable.map((d) => loadOlderForDomain(d)));
    },
    [domainStatus, loadOlderForDomain],
  );

  return {
    mergedProfile,
    allEvents,
    byDomain,
    domainStatus,
    totalLoadedCount,
    totalServerCount,
    hasAnyPartial,
    supportsServerPagedEvents,
    loadOlderForDomain,
    loadOlderForDomains,
  };
}
