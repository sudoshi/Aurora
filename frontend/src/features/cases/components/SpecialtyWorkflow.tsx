import type { ReactNode } from "react";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { humanize } from "@/lib/dates";
import { useCaseTemplate, useCaseTemplates } from "../hooks/useCaseTemplates";
import type { CaseTemplate } from "../types/case";

const words = (values: string[] | null | undefined) => (values ?? []).map(humanize).join(", ");

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return children ? <><dt>{term}</dt><dd>{children}</dd></> : null;
}

/** What a board template prepares: its question, agenda, inputs, roles and stages. */
export function TemplateGuide({ template }: { template: CaseTemplate }) {
  return (
    <>
      {template.clinical_question_prompt && <p className="prose" style={{ marginBottom: 12 }}>{template.clinical_question_prompt}</p>}
      <dl className="definition">
        <Fact term="Agenda">{(template.agenda ?? []).join(", ")}</Fact>
        <Fact term="Decisions">{words(template.decision_types)}</Fact>
        <Fact term="Guidelines">{(template.guideline_sets ?? []).join(", ")}</Fact>
        <Fact term="Roles">{words(template.default_team_roles)}</Fact>
        <Fact term="Review first">{words(template.recommended_tabs)}</Fact>
        <Fact term="Board inputs">{(template.data_schema ?? []).map((f) => f.label).join(", ")}</Fact>
        <Fact term="Candidacy">{(template.candidacy_rubric ?? []).map((r) => r.label).join(", ")}</Fact>
        <Fact term="Stages">{words(template.state_machine?.states)}</Fact>
        <Fact term="Time model">{humanize(template.time_model)}</Fact>
      </dl>
    </>
  );
}

/** The guide for a case: its own template, or the one written for its case type. */
export function SpecialtyWorkflow({ templateSlug, caseType }: { templateSlug?: string | null; caseType: string }) {
  const templates = useCaseTemplates();
  const matched = templates.data?.find((t) => t.case_type === caseType);
  const slug = templateSlug ?? matched?.slug ?? null;
  const detail = useCaseTemplate(slug);
  if (detail.isError || templates.isError) {
    return <QueryErrorState compact message="Unable to load the board guide." onRetry={() => (detail.isError ? detail.refetch() : templates.refetch())} isRetrying={detail.isFetching || templates.isFetching} />;
  }
  if (!detail.data) return null;
  return (
    <details className="panel guide">
      <summary>
        <h2 className="section-title">Board guide</h2>
        <span className="section-note" style={{ order: 1, flexBasis: "100%" }}>{detail.data.name}{templateSlug ? "" : ", suggested for this case type"}</span>
      </summary>
      <TemplateGuide template={detail.data} />
    </details>
  );
}
