// ---------------------------------------------------------------------------
// Decision Support Types — Aurora Copilot
// Aligned with ai/app/models/decision_support.py & ai/app/routers/decision_support.py
// ---------------------------------------------------------------------------

export interface AdvisoryEnvelope {
  error?: string | null;
  evidence_grade?: string;
  disclaimer?: string;
  ai_status?: "ok" | "degraded";
}

export interface TrialSuggestion {
  trial_type: string;
  rationale: string;
  key_criteria_met: string[];
  potential_exclusions: string[];
  confidence: "high" | "medium" | "low";
}

export interface TrialMatchResponse extends AdvisoryEnvelope {
  patient_id: number;
  suggestions: TrialSuggestion[];
}

export interface ConcordanceResult {
  concordant: boolean;
  guideline_referenced: string;
  supporting_evidence: string[];
  concerns: string[];
  alternative_recommendations: string[];
  confidence: "high" | "medium" | "low";
}

export interface GuidelineCheckResponse extends AdvisoryEnvelope {
  result: ConcordanceResult | null;
}

export interface DrugInteraction {
  drug_a: string;
  drug_b: string;
  severity: "major" | "moderate" | "minor";
  mechanism: string;
  clinical_significance: string;
  recommendation: string;
}

export interface DrugInteractionResponse extends AdvisoryEnvelope {
  interactions: DrugInteraction[];
}

export interface VariantInterpretation {
  gene: string;
  variant: string;
  classification: string;
  clinical_significance: string;
  actionable: boolean;
  targeted_therapies: string[];
  clinical_trials: string[];
  references?: string[];
}

export interface VariantInterpretResponse extends AdvisoryEnvelope {
  interpretation: VariantInterpretation | null;
}

export interface PrognosticScore {
  score_name: string;
  value: number;
  interpretation: string;
  category: "low_risk" | "intermediate" | "high_risk";
  components?: Record<string, number | string>;
}

export interface PrognosticResponse extends AdvisoryEnvelope {
  scores: PrognosticScore[];
}

export interface PatientContext {
  patient_id: number;
  conditions: string[];
  medications: string[];
  age?: number;
  sex?: string;
}

export interface RareDiseaseMatch {
  disease_name: string;
  omim_id: string | null;
  confidence: "high" | "medium" | "low";
  matching_features: string[];
  distinguishing_features: string[];
  recommended_workup: string[];
  genetic_testing: string[];
}

export interface RareDiseaseMatchResponse extends AdvisoryEnvelope {
  matches: RareDiseaseMatch[];
}
