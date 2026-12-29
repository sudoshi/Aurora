import { useState } from "react";
import { Loader2, Trash2, Save } from "lucide-react";
import {
  useImagingCriteria,
  useCreateImagingCriterion,
  useDeleteImagingCriterion,
} from "../hooks/useImaging";

const TYPE_LABELS: Record<string, string> = {
  modality: "Modality",
  anatomy: "Anatomy",
  quantitative: "Quantitative",
  ai_classification: "AI Classification",
  dose: "Radiation Dose",
};

export function ImagingCriteriaTab() {
  const { data: criteria, isLoading } = useImagingCriteria();
  const createMutation = useCreateImagingCriterion();
  const deleteMutation = useDeleteImagingCriterion();
  const [name, setName] = useState("");
  const [criteriaType, setCriteriaType] = useState("modality");
  const [description, setDescription] = useState("");
  const [definitionText, setDefinitionText] = useState('{\n  "modality": "CT"\n}');
  const [isShared, setIsShared] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleCreate = () => {
    setFormError(null);

    let criteriaDefinition: Record<string, unknown>;
    try {
      const parsed = JSON.parse(definitionText) as unknown;
      if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") {
        setFormError("Criteria definition must be a JSON object.");
        return;
      }
      criteriaDefinition = parsed as Record<string, unknown>;
    } catch {
      setFormError("Criteria definition must be valid JSON.");
      return;
    }

    if (!name.trim()) {
      setFormError("Name is required.");
      return;
    }

    createMutation.mutate(
      {
        name: name.trim(),
        criteria_type: criteriaType,
        criteria_definition: criteriaDefinition,
        description: description.trim() || undefined,
        is_shared: isShared,
      },
      {
        onSuccess: () => {
          setName("");
          setCriteriaType("modality");
          setDescription("");
          setDefinitionText('{\n  "modality": "CT"\n}');
          setIsShared(false);
        },
      },
    );
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--text-muted)]">
        Saved imaging cohort criteria. Use these in the Cohort Builder to select patients based on
        imaging characteristics.
      </p>

      <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="imaging-criterion-name" className="block text-xs text-[var(--text-muted)] mb-1.5">
              Name
            </label>
            <input
              id="imaging-criterion-name"
              className="w-full rounded-lg bg-[#0A0A18] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[#2DD4BF] focus:ring-1 focus:ring-[#2DD4BF]/40 transition-colors"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Chest CT baseline cohort"
            />
          </div>
          <div>
            <label htmlFor="imaging-criterion-type" className="block text-xs text-[var(--text-muted)] mb-1.5">
              Type
            </label>
            <select
              id="imaging-criterion-type"
              className="w-full rounded-lg bg-[#0A0A18] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] focus:outline-none focus:border-[#2DD4BF] transition-colors"
              value={criteriaType}
              onChange={(e) => setCriteriaType(e.target.value)}
            >
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="imaging-criterion-description" className="block text-xs text-[var(--text-muted)] mb-1.5">
            Description
          </label>
          <input
            id="imaging-criterion-description"
            className="w-full rounded-lg bg-[#0A0A18] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[#2DD4BF] focus:ring-1 focus:ring-[#2DD4BF]/40 transition-colors"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional"
          />
        </div>
        <div>
          <label htmlFor="imaging-criterion-json" className="block text-xs text-[var(--text-muted)] mb-1.5">
            Definition JSON
          </label>
          <textarea
            id="imaging-criterion-json"
            className="min-h-28 w-full rounded-lg bg-[#0A0A18] border border-[#1C1C48] px-3 py-2 text-sm text-[#E8ECF4] placeholder:text-[var(--text-ghost)] focus:outline-none focus:border-[#2DD4BF] focus:ring-1 focus:ring-[#2DD4BF]/40 transition-colors font-mono"
            value={definitionText}
            onChange={(e) => setDefinitionText(e.target.value)}
            spellCheck={false}
          />
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <label className="inline-flex items-center gap-2 text-xs text-[#B4BAC8]">
            <input
              type="checkbox"
              checked={isShared}
              onChange={(e) => setIsShared(e.target.checked)}
              className="h-4 w-4 rounded border-[#1C1C48] bg-[#0A0A18]"
            />
            Shared
          </label>
          {formError && (
            <span role="alert" className="text-xs text-[#F0607A]">
              {formError}
            </span>
          )}
          {createMutation.isError && (
            <span role="alert" className="text-xs text-[#F0607A]">
              {createMutation.error instanceof Error ? createMutation.error.message : "Create failed"}
            </span>
          )}
          <button
            type="button"
            onClick={handleCreate}
            disabled={createMutation.isPending}
            className="ml-auto inline-flex items-center gap-2 rounded-lg bg-[#2DD4BF] px-4 py-2 text-sm font-medium text-[#0A0A18] hover:bg-[#26B8A5] disabled:opacity-50 transition-colors"
          >
            {createMutation.isPending ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Save size={14} aria-hidden="true" />
            )}
            Save Criterion
          </button>
        </div>
      </div>

      {isLoading && (
        <div className="flex items-center gap-2 text-[var(--text-muted)]">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          <span className="text-sm">Loading...</span>
        </div>
      )}

      {!isLoading && !criteria?.length && (
        <div className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-10 text-center text-sm text-[var(--text-muted)]">
          No imaging criteria saved yet.
        </div>
      )}

      <div className="space-y-2">
        {criteria?.map((c) => (
          <div
            key={c.id}
            className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-4 flex items-start gap-4"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="font-medium text-[#E8ECF4] text-sm">{c.name}</span>
                <span className="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium bg-[#1C1C48] text-[#B4BAC8]">
                  {TYPE_LABELS[c.criteria_type] ?? c.criteria_type}
                </span>
                {c.is_shared && (
                  <span className="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium bg-[#2DD4BF]/15 text-[#2DD4BF]">
                    Shared
                  </span>
                )}
              </div>
              {c.description && <p className="text-sm text-[var(--text-muted)] mb-2">{c.description}</p>}
              <pre className="text-xs text-[var(--text-muted)] mt-2 bg-[#0A0A18] border border-[#1C1C48] rounded-lg p-2 overflow-auto">
                {JSON.stringify(c.criteria_definition, null, 2)}
              </pre>
            </div>
            <button
              type="button"
              onClick={() => deleteMutation.mutate(c.id)}
              disabled={deleteMutation.isPending}
              aria-label={`Delete criterion ${c.name}`}
              className="p-1.5 rounded text-[var(--text-muted)] hover:text-[#F0607A] hover:bg-[#F0607A]/10 disabled:opacity-40 transition-colors flex-shrink-0"
              title="Delete criterion"
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
