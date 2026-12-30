import { useSearchParams } from "react-router-dom";
import { PinOff } from "lucide-react";
import { formatDate } from "@/lib/dates";
import { usePins, useUnpinMessage } from "../../api";
import { plainText } from "../../utils/text";

export function PinnedList({ slug }: { slug: string }) {
  const { data: pins = [], isLoading, isError } = usePins(slug);
  const unpin = useUnpinMessage();
  const [, setParams] = useSearchParams();

  if (isLoading) return <div className="skeleton skeleton-card" />;
  if (isError) return <p role="alert" className="form-error">The pinned messages could not be loaded.</p>;
  if (pins.length === 0) return <p className="section-note">No pinned messages. Pin one from the menu on any message to keep it here.</p>;

  return (
    <ul className="rows">
      {pins.map((pin) => (
        <li key={pin.id} className="row" style={{ alignItems: "flex-start" }}>
          <button type="button" className="row-main" style={{ textAlign: "left" }} onClick={() => setParams({ highlight: String(pin.message.id) })}>
            <span className="row-title clamp-3">{plainText(pin.message.body)}</span>
            <span className="row-meta">{pin.message.user.name}, pinned {formatDate(pin.pinned_at)}{pin.pinned_by ? ` by ${pin.pinned_by.name}` : ""}</span>
          </button>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Unpin message" title="Unpin" disabled={unpin.isPending} onClick={() => unpin.mutate({ slug, pinId: pin.id })}><PinOff size={15} aria-hidden="true" /></button>
        </li>
      ))}
    </ul>
  );
}
