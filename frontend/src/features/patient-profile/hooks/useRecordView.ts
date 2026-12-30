import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import type { RecordLane } from "@/config/lanes";
import type { DomainTab } from "../types/profile";

export const RECORD_VIEWS = ["summary", "timeline", "list", "labs", "visits", "notes", "imaging", "genomics", "diagnosis", "similar"] as const;
export type RecordView = (typeof RECORD_VIEWS)[number];

const DOMAINS: readonly DomainTab[] = ["all", "condition", "medication", "procedure", "measurement", "observation", "visit"];

export type OpenView = (view: RecordView, domain?: DomainTab) => void;

/** The open view and record-type filter live in the URL, so they can be linked and survive a reload. */
export function useRecordView(viewParam: string): { view: RecordView; domain: DomainTab; openView: OpenView } {
  const [params, setParams] = useSearchParams();
  const view = RECORD_VIEWS.find((v) => v === params.get(viewParam)) ?? "summary";
  const domain = DOMAINS.find((d) => d === params.get("type")) ?? "all";
  const openView = useCallback<OpenView>((next, nextDomain) => {
    setParams((current) => {
      const updated = new URLSearchParams(current);
      if (next === "summary") updated.delete(viewParam);
      else updated.set(viewParam, next);
      if (next === "list" && nextDomain && nextDomain !== "all") updated.set("type", nextDomain);
      else updated.delete("type");
      return updated;
    }, { replace: true });
  }, [setParams, viewParam]);
  return { view, domain, openView };
}

export function viewForLane(lane: RecordLane): [RecordView, DomainTab?] {
  switch (lane) {
    case "measurement": return ["labs"];
    case "visit": return ["visits"];
    case "note": return ["notes"];
    case "imaging": return ["imaging"];
    case "genomic": return ["genomics"];
    default: return ["list", lane];
  }
}

/** Opens the view that holds a record reference such as "genomic:42". */
export function viewForRef(ref: string): [RecordView, DomainTab?] {
  const domain = ref.split(":")[0];
  if (domain === "general") return ["notes"];
  return domain === "condition" || domain === "medication" || domain === "procedure" || domain === "observation" || domain === "measurement" || domain === "imaging" || domain === "genomic"
    ? viewForLane(domain) : ["summary"];
}
