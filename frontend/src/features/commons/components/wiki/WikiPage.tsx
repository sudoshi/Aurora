import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { formatDate } from "@/lib/dates";
import { useWikiArticles } from "../../api";
import { WikiArticleForm } from "./WikiArticleForm";
import { WikiArticleView } from "./WikiArticleView";

/** The article is in the URL (?article=slug) so it can be linked. */
export function WikiPage() {
  const [params, setParams] = useSearchParams();
  const [writing, setWriting] = useState(false);
  const slug = params.get("article");

  function open(article: string | null) {
    setWriting(false);
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (article) next.set("article", article);
      else next.delete("article");
      return next;
    });
  }

  return (
    <div className="commons-scroll">
      <div className="commons-view">
        {writing ? <WikiArticleForm onCancel={() => setWriting(false)} onSaved={(article) => open(article.slug)} />
          : slug ? <WikiArticleView key={slug} slug={slug} onBack={() => open(null)} />
          : <ArticleList onOpen={open} onWrite={() => setWriting(true)} />}
      </div>
    </div>
  );
}

function ArticleList({ onOpen, onWrite }: { onOpen: (slug: string) => void; onWrite: () => void }) {
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const { data: articles = [], isLoading, isError, isFetching, refetch } = useWikiArticles(query.trim() || undefined, tag || undefined);
  const tags = [...new Set([...(tag ? [tag] : []), ...articles.flatMap((article) => article.tags ?? [])])].slice(0, 12);
  const filtered = query.trim() !== "" || tag !== "";

  return (
    <>
      <div className="toolbar">
        <div className="search-bar" style={{ flex: "1 1 220px" }}>
          <Search size={15} aria-hidden="true" />
          <input type="text" aria-label="Search articles" placeholder="Search articles" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        <Button variant="primary" size="sm" className="ml-auto" onClick={onWrite}>New article</Button>
      </div>
      {tags.length > 0 && (
        <div className="ai-suggestions" role="group" aria-label="Filter by tag" style={{ marginTop: 12 }}>
          {tags.map((name) => <button key={name} type="button" className="filter-chip" aria-pressed={tag === name} onClick={() => setTag(tag === name ? "" : name)}>{name}</button>)}
        </div>
      )}
      {isLoading && <div className="skeleton skeleton-card" style={{ marginTop: 20 }} />}
      {isError && <QueryErrorState message="Unable to load articles." onRetry={() => void refetch()} isRetrying={isFetching} />}
      {!isLoading && !isError && articles.length === 0 && (
        <div className="empty-state">
          <p className="empty-title">{filtered ? "No article matches" : "No articles yet"}</p>
          <p className="empty-message">{filtered ? "Try another word or clear the tag." : "Write down protocols, meeting routines and answers people ask for twice. Everyone can edit an article, and each version is kept."}</p>
        </div>
      )}
      <ul className="rows" style={{ marginTop: 14 }}>
        {articles.map((article) => (
          <li key={article.id}>
            <button type="button" className="row" style={{ width: "100%", textAlign: "left" }} onClick={() => onOpen(article.slug)}>
              <span className="row-main">
                <span className="row-title">{article.title}</span>
                <span className="row-meta">{article.author?.name ? `${article.author.name}, ` : ""}changed {formatDate(article.updated_at)}{article.tags?.length ? `, ${article.tags.join(", ")}` : ""}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
