import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  addCriterion,
  confirmClassification,
  createClassification,
  deleteCriterion,
  getAcmgCatalog,
  listClassifications,
} from "../api/classificationApi";
import type { AcmgClassification, AcmgStrength, CreateClassificationInput, VariantClassification } from "../types";

const KEY = "variant-classification";

export function useAcmgCatalog() {
  return useQuery({ queryKey: [KEY, "catalog"], queryFn: getAcmgCatalog, staleTime: 60 * 60 * 1000 });
}

export function useClassifications(variantId: number) {
  return useQuery({
    queryKey: [KEY, "variant", variantId],
    queryFn: () => listClassifications(variantId),
    enabled: variantId > 0,
  });
}

/** Every write returns the whole classification, so the list is updated in place. */
function store(qc: QueryClient, saved: VariantClassification) {
  qc.setQueryData<VariantClassification[]>([KEY, "variant", saved.genomic_variant_id], (old = []) =>
    old.some((c) => c.id === saved.id) ? old.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...old],
  );
}

export function useCreateClassification(variantId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateClassificationInput) => createClassification(variantId, input),
    onSuccess: (saved) => store(qc, saved),
  });
}

export function useAddCriterion(classificationId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { code: string; applied_strength: AcmgStrength; rationale?: string }) =>
      addCriterion(classificationId, payload),
    onSuccess: (saved) => store(qc, saved),
  });
}

export function useDeleteCriterion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (criterionId: number) => deleteCriterion(criterionId),
    onSuccess: (saved) => store(qc, saved),
  });
}

export function useConfirmClassification(classificationId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { final_classification: AcmgClassification; override_reason?: string }) =>
      confirmClassification(classificationId, payload),
    onSuccess: (saved) => store(qc, saved),
  });
}
