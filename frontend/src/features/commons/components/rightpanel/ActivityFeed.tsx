import { Link } from "react-router-dom";
import { formatDateTime } from "@/lib/dates";
import { useActivities } from "../../api";

/** Channel events; with no channel, everything the user can see. */
export function ActivityFeed({ slug }: { slug?: string }) {
  const { data: activities = [], isLoading, isError } = useActivities(slug);

  if (isLoading) return <div className="skeleton skeleton-card" />;
  if (isError) return <p role="alert" className="form-error">The activity could not be loaded.</p>;
  if (activities.length === 0) {
    return <p className="section-note">{slug ? "Nothing is recorded for this channel yet." : "Nothing is recorded yet."}</p>;
  }

  return (
    <ul className="rows">
      {activities.map((item) => (
        <li key={item.id} className="row">
          <span className="row-main">
            <span className="row-title">{item.title}</span>
            {item.description && <span className="row-meta clamp-3">{item.description}</span>}
            <span className="row-meta">
              {item.user?.name ? `${item.user.name}, ` : ""}{formatDateTime(item.created_at)}
              {!slug && item.channel && <> in <Link className="link" to={`/commons/${item.channel.slug}`}>#{item.channel.slug}</Link></>}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
