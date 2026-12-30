import { useQuery } from "@tanstack/react-query";
import { getCaseTemplate, getCaseTemplates } from "../api/caseTemplatesApi";

export function useCaseTemplates(activeOnly = true) {
  return useQuery({
    queryKey: ["case-templates", { activeOnly }],
    queryFn: () => getCaseTemplates(activeOnly),
    staleTime: 5 * 60 * 1000,
  });
}

export function useCaseTemplate(slug: string | null) {
  return useQuery({
    queryKey: ["case-templates", slug],
    queryFn: () => getCaseTemplate(slug ?? ""),
    enabled: Boolean(slug),
    staleTime: 5 * 60 * 1000,
  });
}
