import { useEffect, useMemo, useState, type FormEvent } from "react";
import axios from "axios";
import { useQueryClient } from "@tanstack/react-query";
import {
  ClipboardList,
  GitBranch,
  Pencil,
  Save,
  X,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Tag,
} from "lucide-react";
import type { BoardTemplateField, ClinicalCase } from "../../types/case";
import { useTransitionCase, useUpdateCaseWithMeta } from "../../hooks/useCases";

function formatStageLabel(stage: string): string {
  return stage.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function isSelectField(field: BoardTemplateField): boolean {
  return (
    field.type === "select" ||
    (Array.isArray(field.options) && field.options.length > 0)
  );
}

function toStringMap(
  schema: BoardTemplateField[],
  structured: Record<string, unknown> | null | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of schema) {
    const raw = structured?.[field.key];
    out[field.key] = raw == null ? "" : String(raw);
  }
  if (structured) {
    for (const [k, v] of Object.entries(structured)) {
      if (!(k in out)) {
        out[k] = v == null ? "" : String(v);
      }
    }
  }
  return out;
}

function extractApiMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const msg = (error.response?.data as { message?: string } | undefined)?.message;
    if (typeof msg === "string" && msg.trim()) return msg.trim();
  }
  return fallback;
}

interface CaseTemplatePanelProps {
  clinicalCase: ClinicalCase;
}

/**
 * Renders board-template metadata, clinician-entered structured inputs
 * (with inline correction via PUT /cases/{id} and meta.warnings display),
 * explicit stage transitions via POST /cases/{id}/transition, and case
 * annotations. Never computes scores, thresholds, or recommendations.
 */
export function CaseTemplatePanel({ clinicalCase }: CaseTemplatePanelProps) {
  const qc = useQueryClient();
  const updateCase = useUpdateCaseWithMeta();
  const transitionCase = useTransitionCase();

  const template = clinicalCase.template ?? null;
  const schema = useMemo(() => template?.data_schema ?? [], [template?.data_schema]);
  const structured = clinicalCase.structured_data ?? null;
  const canUpdate = clinicalCase.can_update === true;
  const allowedTransitions = clinicalCase.allowed_transitions ?? [];
  const annotations = clinicalCase.annotations ?? [];

  const [editingInputs, setEditingInputs] = useState(false);
  const [draftInputs, setDraftInputs] = useState<Record<string, string>>(() =>
    toStringMap(schema, structured),
  );
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveWarnings, setSaveWarnings] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [nextStage, setNextStage] = useState<string>(allowedTransitions[0] ?? "");
  const [stageNotice, setStageNotice] = useState<string | null>(null);
  const [stageError, setStageError] = useState<string | null>(null);

  // Sync draft inputs and default nextStage whenever the refreshed case changes
  useEffect(() => {
    if (!editingInputs) {
      setDraftInputs(toStringMap(schema, structured));
    }
  }, [clinicalCase.id, clinicalCase.updated_at, editingInputs, schema, structured]);

  useEffect(() => {
    setNextStage((prev) =>
      allowedTransitions.includes(prev) ? prev : (allowedTransitions[0] ?? ""),
    );
  }, [clinicalCase.state, allowedTransitions.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasContent =
    Boolean(template) ||
    Boolean(clinicalCase.state) ||
    (structured != null && Object.keys(structured).length > 0) ||
    annotations.length > 0;

  if (!hasContent) return null;

  const extraKeys = structured
    ? Object.keys(structured).filter((k) => !schema.some((f) => f.key === k))
    : [];

  const handleSaveInputs = (e: FormEvent) => {
    e.preventDefault();
    if (!canUpdate) return;
    setSaveError(null);
    setSaveSuccess(null);
    setSaveWarnings([]);

    const wholeMap: Record<string, string | null> = {};
    for (const field of schema) {
      const trimmed = (draftInputs[field.key] ?? "").trim();
      wholeMap[field.key] = trimmed === "" ? null : trimmed;
    }
    for (const key of extraKeys) {
      const trimmed = (draftInputs[key] ?? "").trim();
      wholeMap[key] = trimmed === "" ? null : trimmed;
    }

    updateCase.mutate(
      { id: clinicalCase.id, data: { structured_data: wholeMap } },
      {
        onSuccess: ({ warnings }) => {
          setEditingInputs(false);
          setSaveSuccess("Board inputs saved.");
          setSaveWarnings(warnings);
        },
        onError: (err) => {
          setSaveError(
            extractApiMessage(err, "Unable to save board inputs. Please try again."),
          );
        },
      },
    );
  };

  const handleTransition = () => {
    if (!canUpdate || !clinicalCase.state || !nextStage) return;
    setStageError(null);
    setStageNotice(null);

    transitionCase.mutate(
      { id: clinicalCase.id, from: clinicalCase.state, to: nextStage },
      {
        onSuccess: () => {
          setStageNotice(`Stage updated to ${formatStageLabel(nextStage)}.`);
        },
        onError: (err) => {
          if (axios.isAxiosError(err) && err.response?.status === 409) {
            setStageError(
              extractApiMessage(
                err,
                "This case stage was changed by someone else. Refreshing current stage.",
              ),
            );
            void qc.invalidateQueries({ queryKey: ["cases", clinicalCase.id] });
            return;
          }
          if (axios.isAxiosError(err) && err.response?.status === 422) {
            setStageError(
              extractApiMessage(
                err,
                "Selected stage transition is not valid for the current stage.",
              ),
            );
            return;
          }
          setStageError("Unable to change case stage. Please try again.");
        },
      },
    );
  };

  return (
    <div className="space-y-4">
      {(template || clinicalCase.state || schema.length > 0 || extraKeys.length > 0) && (
        <section
          aria-label={template ? template.name : "Board Workflow"}
          className="rounded-lg border border-[#1C1C48] bg-[#16163A] p-4 space-y-4"
        >
          {/* Header & Stage workflow */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1C1C48] pb-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <ClipboardList size={15} className="text-[#2DD4BF] shrink-0" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#E8ECF4]">
                  {template?.name ?? "Board Workflow"}
                </h2>
                {clinicalCase.state && (
                  <span
                    data-testid="case-stage-badge"
                    className="inline-flex items-center gap-1 rounded-full border border-[#60A5FA]/30 bg-[#60A5FA]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#60A5FA]"
                  >
                    <GitBranch size={11} aria-hidden="true" />
                    Stage: {formatStageLabel(clinicalCase.state)}
                  </span>
                )}
              </div>
              {template?.description && (
                <p className="text-xs text-[var(--text-muted)]">{template.description}</p>
              )}
            </div>

            {/* Explicit stage transition control */}
            {canUpdate && clinicalCase.state && allowedTransitions.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="case-next-stage" className="sr-only">
                  Next stage
                </label>
                <select
                  id="case-next-stage"
                  aria-label="Next stage"
                  value={nextStage}
                  onChange={(e) => setNextStage(e.target.value)}
                  disabled={transitionCase.isPending}
                  className="rounded-lg border border-[#222256] bg-[#10102A] px-3 py-1.5 text-xs text-[#E8ECF4] focus:border-[#2DD4BF] focus:outline-none disabled:opacity-50"
                >
                  {allowedTransitions.map((st) => (
                    <option key={st} value={st}>
                      {formatStageLabel(st)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleTransition}
                  disabled={!nextStage || transitionCase.isPending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] px-3 py-1.5 text-xs font-semibold text-[#0A0A18] hover:bg-[#25B8A5] disabled:opacity-50 transition-colors"
                >
                  {transitionCase.isPending ? (
                    <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <GitBranch size={12} aria-hidden="true" />
                  )}
                  Change Stage
                </button>
              </div>
            )}
          </div>

          {stageNotice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-md border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-3 py-2 text-xs text-[#2DD4BF]"
            >
              <CheckCircle2 size={13} aria-hidden="true" />
              <span>{stageNotice}</span>
            </div>
          )}

          {stageError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-md border border-[#F0607A]/30 bg-[#F0607A]/10 px-3 py-2 text-xs text-[#F0607A]"
            >
              <AlertCircle size={13} aria-hidden="true" />
              <span>{stageError}</span>
            </div>
          )}

          {/* Board-specific fields */}
          {(schema.length > 0 || extraKeys.length > 0) && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Board Inputs (Recorded as Entered)
                </h3>
                {canUpdate && !editingInputs && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftInputs(toStringMap(schema, structured));
                      setSaveError(null);
                      setSaveSuccess(null);
                      setEditingInputs(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#222256] bg-[#10102A] px-2.5 py-1 text-xs font-medium text-[#B4BAC8] hover:border-[#2DD4BF]/50 hover:text-[#E8ECF4] transition-colors"
                  >
                    <Pencil size={12} aria-hidden="true" />
                    Edit Inputs
                  </button>
                )}
              </div>

              {saveSuccess && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-md border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-3 py-2 text-xs text-[#2DD4BF]"
                >
                  <CheckCircle2 size={13} aria-hidden="true" />
                  <span>{saveSuccess}</span>
                </div>
              )}

              {saveWarnings.length > 0 && (
                <div
                  role="status"
                  data-testid="case-save-warnings"
                  className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 space-y-1"
                >
                  <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                    <AlertTriangle size={13} aria-hidden="true" />
                    <span>Saved with input warnings</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {saveWarnings.map((w, idx) => (
                      <li key={`${idx}-${w}`}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {saveError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-md border border-[#F0607A]/30 bg-[#F0607A]/10 px-3 py-2 text-xs text-[#F0607A]"
                >
                  <AlertCircle size={13} aria-hidden="true" />
                  <span>{saveError}</span>
                </div>
              )}

              {editingInputs ? (
                <form onSubmit={handleSaveInputs} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {schema.map((field) => {
                      const val = draftInputs[field.key] ?? "";
                      const selectField = isSelectField(field);
                      const options = field.options ?? [];

                      return (
                        <div key={field.key} className="form-group">
                          <label
                            htmlFor={`overview-sd-${field.key}`}
                            className="form-label"
                          >
                            {field.label}
                            {field.required && (
                              <span className="ml-1 text-[#F0607A]" aria-hidden="true">
                                *
                              </span>
                            )}
                          </label>
                          {selectField ? (
                            <select
                              id={`overview-sd-${field.key}`}
                              value={val}
                              required={field.required}
                              onChange={(e) =>
                                setDraftInputs((prev) => ({
                                  ...prev,
                                  [field.key]: e.target.value,
                                }))
                              }
                              className="form-input"
                            >
                              <option value="">Not entered</option>
                              {val && !options.includes(val) && (
                                <option value={val}>{val} (current)</option>
                              )}
                              {options.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : field.type === "number" ? (
                            <input
                              id={`overview-sd-${field.key}`}
                              type="number"
                              step="any"
                              inputMode="decimal"
                              value={val}
                              required={field.required}
                              onChange={(e) =>
                                setDraftInputs((prev) => ({
                                  ...prev,
                                  [field.key]: e.target.value,
                                }))
                              }
                              className="form-input"
                            />
                          ) : (
                            <input
                              id={`overview-sd-${field.key}`}
                              type="text"
                              value={val}
                              required={field.required}
                              onChange={(e) =>
                                setDraftInputs((prev) => ({
                                  ...prev,
                                  [field.key]: e.target.value,
                                }))
                              }
                              className="form-input"
                            />
                          )}
                        </div>
                      );
                    })}

                    {extraKeys.map((key) => (
                      <div key={key} className="form-group">
                        <label htmlFor={`overview-sd-${key}`} className="form-label">
                          {formatStageLabel(key)}
                        </label>
                        <input
                          id={`overview-sd-${key}`}
                          type="text"
                          value={draftInputs[key] ?? ""}
                          onChange={(e) =>
                            setDraftInputs((prev) => ({
                              ...prev,
                              [key]: e.target.value,
                            }))
                          }
                          className="form-input"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-[#1C1C48]">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingInputs(false);
                        setSaveError(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#222256] bg-[#10102A] px-3 py-1.5 text-xs text-[#B4BAC8] hover:text-[#E8ECF4]"
                    >
                      <X size={12} aria-hidden="true" />
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={updateCase.isPending}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2DD4BF] px-3 py-1.5 text-xs font-semibold text-[#0A0A18] hover:bg-[#25B8A5] disabled:opacity-50"
                    >
                      {updateCase.isPending ? (
                        <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Save size={12} aria-hidden="true" />
                      )}
                      {updateCase.isPending ? "Saving..." : "Save Inputs"}
                    </button>
                  </div>
                </form>
              ) : (
                <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {schema.map((field) => {
                    const raw = structured?.[field.key];
                    const display =
                      raw == null || String(raw).trim() === ""
                        ? null
                        : String(raw);
                    return (
                      <div
                        key={field.key}
                        className="rounded-md border border-[#1C1C48] bg-[#10102A] px-3 py-2"
                      >
                        <dt className="text-[11px] text-[var(--text-muted)]">
                          {field.label}
                        </dt>
                        <dd className="mt-0.5 text-xs font-medium text-[#E8ECF4] break-words">
                          {display ?? (
                            <span className="font-normal text-[var(--text-muted)]">
                              Not entered
                            </span>
                          )}
                        </dd>
                      </div>
                    );
                  })}
                  {extraKeys.map((key) => {
                    const raw = structured?.[key];
                    const display =
                      raw == null || String(raw).trim() === ""
                        ? null
                        : String(raw);
                    return (
                      <div
                        key={key}
                        className="rounded-md border border-[#1C1C48] bg-[#10102A] px-3 py-2"
                      >
                        <dt className="text-[11px] text-[var(--text-muted)]">
                          {formatStageLabel(key)}
                        </dt>
                        <dd className="mt-0.5 text-xs font-medium text-[#E8ECF4] break-words">
                          {display ?? (
                            <span className="font-normal text-[var(--text-muted)]">
                              Not entered
                            </span>
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              )}
            </div>
          )}
        </section>
      )}

      {/* Annotations included with GET /cases/{id} */}
      {annotations.length > 0 && (
        <section
          aria-label="Case Annotations"
          className="rounded-lg border border-[#1C1C48] bg-[#16163A] p-4 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Tag size={14} className="text-[#A78BFA]" aria-hidden="true" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Case Annotations ({annotations.length})
            </h2>
          </div>
          <div className="space-y-2">
            {annotations.map((ann) => (
              <div
                key={ann.id}
                className="rounded-md border border-[#1C1C48] bg-[#10102A] px-3 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <span className="rounded bg-[#1C1C48] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    {ann.domain.replace(/_/g, " ")}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    {ann.user?.name ? `${ann.user.name} · ` : ""}
                    {new Date(ann.created_at).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </span>
                </div>
                <p className="text-[#E8ECF4] whitespace-pre-wrap">{ann.content}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
