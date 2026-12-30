import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { StateBadge } from "@/components/ui/StateBadge";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDateTime } from "@/lib/dates";
import { useResolveReview, useReviews } from "../../api";
import type { ReviewRequest } from "../../types";
import { plainText } from "../../utils/text";

export function ReviewList({ slug }: { slug: string }) {
  const { data: reviews = [], isLoading, isError } = useReviews(slug);

  if (isLoading) return <div className="skeleton skeleton-card" />;
  if (isError) return <p role="alert" className="form-error">The reviews could not be loaded.</p>;
  if (reviews.length === 0) return <p className="section-note">No review requests. Ask for one from the menu on any message.</p>;

  const groups = [
    { label: "Waiting", items: reviews.filter((review) => review.status === "pending") },
    { label: "Resolved", items: reviews.filter((review) => review.status !== "pending") },
  ].filter((group) => group.items.length > 0);

  return (
    <div className="stack">
      {groups.map((group) => (
        <section key={group.label}>
          <h3 className="section-note">{group.label} ({group.items.length})</h3>
          <ul className="rows">{group.items.map((review) => <ReviewItem key={review.id} review={review} slug={slug} />)}</ul>
        </section>
      ))}
    </div>
  );
}

function ReviewItem({ review, slug }: { review: ReviewRequest; slug: string }) {
  const resolve = useResolveReview();
  const [comment, setComment] = useState("");
  const [asking, setAsking] = useState(false);
  const pending = review.status === "pending";

  return (
    <li style={{ padding: "11px 0" }}>
      <p className="clamp-3">{review.message ? plainText(review.message.body) : "The message was deleted."}</p>
      <p className="section-note" style={{ marginTop: 3 }}>
        Asked by {review.requester?.name ?? "a former user"}{review.reviewer && pending ? ` of ${review.reviewer.name}` : ""}, {formatDateTime(review.created_at)}
      </p>
      {!pending && (
        <div style={{ marginTop: 6 }}>
          <StateBadge value={review.status} />
          <p className="section-note" style={{ marginTop: 4 }}>
            {review.reviewer?.name ?? "A reviewer"}{review.resolved_at ? `, ${formatDateTime(review.resolved_at)}` : ""}{review.comment ? `: “${review.comment}”` : ""}
          </p>
        </div>
      )}
      {pending && !asking && (
        <div className="toolbar" style={{ marginTop: 8 }}>
          <Button size="sm" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: review.id, slug, status: "approved" })}>Approve</Button>
          <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>Ask for changes</Button>
        </div>
      )}
      {pending && asking && (
        <div style={{ marginTop: 8 }}>
          <input autoFocus className="form-input" aria-label="What needs to change" placeholder="What needs to change" value={comment} onChange={(event) => setComment(event.target.value)} />
          <div className="toolbar" style={{ marginTop: 8 }}>
            <Button size="sm" disabled={resolve.isPending || !comment.trim()} onClick={() => resolve.mutate({ id: review.id, slug, status: "changes_requested", comment: comment.trim() })}>Send</Button>
            <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {resolve.isError && <p role="alert" className="form-error">{apiErrorMessage(resolve.error, "The review was not saved. Try again.")}</p>}
    </li>
  );
}
