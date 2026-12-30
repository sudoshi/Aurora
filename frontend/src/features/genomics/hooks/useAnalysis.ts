import { keepPreviousData, useQuery } from "@tanstack/react-query";
import apiClient from "@/lib/api-client";
import type { SurvivalData } from "../utils/survival";

export interface MatrixRow {
  gene: string;
  drug: string;
  n: number;
  event_rate: number;
}

export interface Characterization {
  top_genes: { gene: string; n: number; pct: number }[];
  tmb_distribution: { bucket: string; count: number }[];
  variant_type_dist: Record<string, number>;
  total_variants: number;
  total_patients?: number;
}

const KEY = ["genomics", "analysis"];

export function useSurvival(gene: string, hgvs: string) {
  return useQuery({
    queryKey: [...KEY, "survival", gene, hgvs],
    queryFn: async () => (await apiClient.get<{ data: SurvivalData }>("/genomics/analysis/survival", { params: { gene, hgvs: hgvs || undefined } })).data.data,
    enabled: gene !== "",
    placeholderData: keepPreviousData,
  });
}

export function useTreatmentMatrix(genes: string[]) {
  return useQuery({
    queryKey: [...KEY, "matrix", genes],
    queryFn: async () => (await apiClient.get<{ data: MatrixRow[] }>("/genomics/analysis/treatment-matrix", { params: { genes } })).data.data,
    enabled: genes.length > 0,
    placeholderData: keepPreviousData,
  });
}

export function useCharacterization() {
  return useQuery({
    queryKey: [...KEY, "characterization"],
    queryFn: async () => (await apiClient.get<{ data: Characterization }>("/genomics/analysis/characterization")).data.data,
  });
}
