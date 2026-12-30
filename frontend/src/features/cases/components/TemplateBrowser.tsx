import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useCaseTemplate, useCaseTemplates } from "../hooks/useCaseTemplates";
import { TemplateGuide } from "./SpecialtyWorkflow";

export function TemplateBrowser({ onClose, onUse }: { onClose: () => void; onUse: (slug: string) => void }) {
  const templates = useCaseTemplates();
  const [chosen, setChosen] = useState<string | null>(null);
  const slug = chosen ?? templates.data?.[0]?.slug ?? null;
  const detail = useCaseTemplate(slug);

  return (
    <Modal open onClose={onClose} title="Board templates" size="lg" footer={(
      <button type="button" className="btn btn-primary" disabled={!detail.data} onClick={() => slug && onUse(slug)}>Start a case with this template</button>
    )}>
      {templates.isError && <QueryErrorState message="Unable to load board templates. Please try again." onRetry={() => templates.refetch()} isRetrying={templates.isFetching} />}
      {templates.data?.length === 0 && <p className="section-note">No board template is active.</p>}
      {slug && (
        <div className="form-group">
          <label className="form-label" htmlFor="template-choice">Template</label>
          <select id="template-choice" className="form-input form-select" value={slug} onChange={(e) => setChosen(e.target.value)}>
            {templates.data?.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}
          </select>
          {detail.data?.description && <p className="form-helper">{detail.data.description}</p>}
        </div>
      )}
      {detail.isLoading && <div className="skeleton" style={{ height: 160 }} />}
      {detail.isError && <QueryErrorState message="Unable to load this template. Please try again." onRetry={() => detail.refetch()} isRetrying={detail.isFetching} />}
      {detail.data && <TemplateGuide template={detail.data} />}
    </Modal>
  );
}
