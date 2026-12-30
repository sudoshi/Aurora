import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { Modal } from "@/components/ui/Modal";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useAuthStore } from "@/stores/authStore";
import type { WikiRevision } from "../../types";
import { useDeleteWikiArticle, useWikiArticle, useWikiRevisions } from "../../api";
import { ConfirmDelete } from "../ConfirmDelete";
import { MessageBody } from "../chat/MessageBody";
import { WikiArticleForm } from "./WikiArticleForm";

export function WikiArticleView({ slug, onBack }: { slug: string; onBack: () => void }) {
  const userId = useAuthStore((state) => state.user?.id);
  const { data: article, isLoading, isError, isFetching, refetch } = useWikiArticle(slug);
  const remove = useDeleteWikiArticle();
  const [mode, setMode] = useState<"read" | "edit" | "history" | "delete">("read");
  const back = <button type="button" className="link" onClick={onBack}>All articles</button>;

  if (isLoading) return <div className="skeleton skeleton-card" />;
  if (isError || !article) return <>{back}<QueryErrorState message="Unable to load this article." onRetry={() => void refetch()} isRetrying={isFetching} /></>;
  if (mode === "edit") return <WikiArticleForm article={article} onCancel={() => setMode("read")} onSaved={() => setMode("read")} />;

  return (
    <article>
      <div className="toolbar">
        {back}
        <div className="toolbar toolbar-end">
          <Button size="sm" onClick={() => setMode("edit")}>Edit</Button>
          <Button size="sm" variant="ghost" onClick={() => setMode("history")}>Versions</Button>
          {article.created_by === userId && <Button size="sm" variant="ghost" onClick={() => setMode("delete")}>Delete</Button>}
        </div>
      </div>
      <h3 className="page-title" style={{ marginTop: 18 }}>{article.title}</h3>
      <div className="article-head">
        <span>{article.author?.name ? `Written by ${article.author.name}, ` : ""}{formatDate(article.created_at)}</span>
        {article.last_editor && article.updated_at !== article.created_at && <span>Last changed by {article.last_editor.name}, {formatDateTime(article.updated_at)}</span>}
        {(article.tags ?? []).map((tag) => <Badge key={tag}>{tag}</Badge>)}
      </div>
      <MessageBody body={article.body} />
      {mode === "history" && <Versions slug={slug} onClose={() => setMode("read")} />}
      {mode === "delete" && (
        <ConfirmDelete title="Delete article" text={`“${article.title}” is removed for everyone.`} isPending={remove.isPending} error={remove.error} onClose={() => setMode("read")} onConfirm={() => remove.mutate(slug, { onSuccess: onBack })} />
      )}
    </article>
  );
}

function Versions({ slug, onClose }: { slug: string; onClose: () => void }) {
  const { data: revisions = [], isLoading, isError } = useWikiRevisions(slug);
  const [shown, setShown] = useState<WikiRevision | null>(null);

  if (shown) {
    return (
      <Modal open onClose={() => setShown(null)} title={`Version of ${formatDateTime(shown.created_at)}`} size="lg"><MessageBody body={shown.body} /></Modal>
    );
  }
  return (
    <Drawer open onClose={onClose} title="Versions">
      {isLoading && <div className="skeleton skeleton-card" />}
      {isError && <p role="alert" className="form-error">The versions could not be loaded.</p>}
      <ul className="rows">
        {revisions.map((revision) => (
          <li key={revision.id}>
            <button type="button" className="row" style={{ width: "100%", textAlign: "left" }} onClick={() => setShown(revision)}>
              <span className="row-main">
                <span className="row-title">{revision.edit_summary || "No description"}</span>
                <span className="row-meta">{revision.editor?.name ? `${revision.editor.name}, ` : ""}{formatDateTime(revision.created_at)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Drawer>
  );
}
