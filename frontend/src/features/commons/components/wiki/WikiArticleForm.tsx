import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import type { WikiArticle } from "../../types";
import { useCreateWikiArticle, useUpdateWikiArticle } from "../../api";
import { MessageBody } from "../chat/MessageBody";

interface WikiArticleFormProps {
  article?: WikiArticle;
  onCancel: () => void;
  onSaved: (article: WikiArticle) => void;
}

export function WikiArticleForm({ article, onCancel, onSaved }: WikiArticleFormProps) {
  const create = useCreateWikiArticle();
  const update = useUpdateWikiArticle();
  const [title, setTitle] = useState(article?.title ?? "");
  const [body, setBody] = useState(article?.body ?? "");
  const [tags, setTags] = useState((article?.tags ?? []).join(", "));
  const [summary, setSummary] = useState("");
  const [preview, setPreview] = useState(false);
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;

  function submit(event: FormEvent) {
    event.preventDefault();
    const fields = { title: title.trim(), body: body.trim(), tags: [...new Set(tags.split(",").map((tag) => tag.trim()).filter(Boolean))] };
    if (article) update.mutate({ slug: article.slug, ...fields, edit_summary: summary.trim() || undefined }, { onSuccess: onSaved });
    else create.mutate(fields, { onSuccess: onSaved });
  }

  return (
    <form onSubmit={submit}>
      <h3 className="page-title" style={{ marginBottom: 18 }}>{article ? "Edit article" : "New article"}</h3>
      <div className="form-group">
        <label className="form-label" htmlFor="article-title">Title</label>
        <input id="article-title" autoFocus maxLength={255} className="form-input" value={title} onChange={(event) => setTitle(event.target.value)} />
      </div>
      <div className="form-group">
        <div className="section-head" style={{ marginBottom: 6 }}>
          <label className="form-label" htmlFor="article-body" style={{ margin: 0 }}>Text</label>
          <div className="segmented" role="group" aria-label="Text view">
            <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>Write</button>
            <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>Preview</button>
          </div>
        </div>
        {preview ? <div className="panel" style={{ minHeight: 200 }}><MessageBody body={body || "Nothing written yet."} /></div>
          : <textarea id="article-body" rows={16} maxLength={50000} className="form-input form-textarea" value={body} onChange={(event) => setBody(event.target.value)} />}
        <p className="form-helper">Markdown works: # headings, **bold**, lists, tables and links.</p>
      </div>
      <div className="form-grid">
        <div className="form-group">
          <label className="form-label" htmlFor="article-tags">Tags</label>
          <input id="article-tags" className="form-input" placeholder="protocol, tumor board" value={tags} onChange={(event) => setTags(event.target.value)} />
          <p className="form-helper">Separate them with commas.</p>
        </div>
        {article && (
          <div className="form-group">
            <label className="form-label" htmlFor="article-summary">What changed</label>
            <input id="article-summary" maxLength={255} className="form-input" value={summary} onChange={(event) => setSummary(event.target.value)} />
          </div>
        )}
      </div>
      {error && <p role="alert" className="form-error">{apiErrorMessage(error, "The article was not saved. Try again.")}</p>}
      <div className="toolbar">
        <Button type="submit" variant="primary" disabled={pending || !title.trim() || !body.trim()}>{pending ? "Saving" : article ? "Save" : "Publish"}</Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
