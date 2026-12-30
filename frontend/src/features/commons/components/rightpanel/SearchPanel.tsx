import { useState } from "react";
import { Link } from "react-router-dom";
import { Search } from "lucide-react";
import { formatDateTime } from "@/lib/dates";
import { useSearchMessages } from "../../api";
import { plainText } from "../../utils/text";

export function SearchPanel({ slug }: { slug: string }) {
  const [query, setQuery] = useState("");
  const [everywhere, setEverywhere] = useState(false);
  const term = query.trim();
  const { data: results = [], isLoading, isError } = useSearchMessages(term, everywhere ? undefined : slug);

  return (
    <>
      <div className="search-bar">
        <Search size={15} aria-hidden="true" />
        <input type="text" aria-label="Search messages" placeholder="Search messages" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <label className="form-check section-note" style={{ margin: "9px 0 12px" }}>
        <input type="checkbox" checked={everywhere} onChange={(event) => setEverywhere(event.target.checked)} />All channels
      </label>
      {term.length < 2 && <p className="section-note">Type at least two characters. The search matches whole words.</p>}
      {isLoading && <div className="skeleton skeleton-card" />}
      {isError && <p role="alert" className="form-error">The search failed. Try again.</p>}
      {term.length >= 2 && !isLoading && !isError && results.length === 0 && <p className="section-note">No message matches “{term}”.</p>}
      <ul className="rows">
        {results.map((message) => (
          <li key={message.id}>
            <Link className="row" to={`/commons/${message.channel.slug}?highlight=${message.id}`}>
              <span className="row-main">
                <span className="row-title clamp-3">{plainText(message.body)}</span>
                <span className="row-meta">{message.user.name} in #{message.channel.slug}, {formatDateTime(message.created_at)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
