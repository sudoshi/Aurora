import { useState } from "react";
import { Link } from "react-router-dom";
import { Briefcase, Hash, User, type LucideIcon } from "lucide-react";
import { Drawer } from "@/components/ui/Drawer";
import { formatDateTime, humanize } from "@/lib/dates";
import type { ObjectReference, ReferenceType } from "../../types";
import { useObjectDiscussions } from "../../api";
import { plainText } from "../../utils/text";

const ICONS: Record<ReferenceType, LucideIcon> = { case: Briefcase, patient: User, channel: Hash };

const PATHS: Record<ReferenceType, string> = { case: "/cases", patient: "/profiles", channel: "/commons" };

/** A case or patient a message points to, and the other messages about it. */
export function ObjectReferenceCard({ reference }: { reference: ObjectReference }) {
  const { referenceable_type: type, referenceable_id: id, display_name: name } = reference;
  const [open, setOpen] = useState(false);
  const discussions = useObjectDiscussions(type, id, open);
  const Icon = ICONS[type] ?? Hash;
  const path = `${PATHS[type] ?? "/commons"}/${id}`;

  return (
    <>
      <button type="button" className="filter-chip" onClick={() => setOpen(true)} aria-label={`${humanize(type)}: ${name}`}>
        <Icon size={14} aria-hidden="true" />
        {name}
      </button>
      {open && (
        <Drawer open onClose={() => setOpen(false)} title={name} footer={<Link className="btn btn-primary" to={path}>Open {type}</Link>}>
          <div className="section-head">
            <h3 className="section-title">Messages about this {type}</h3>
            {discussions.data && <span className="section-note num">{discussions.data.length}</span>}
          </div>
          {discussions.isLoading && <div className="skeleton skeleton-card" />}
          {discussions.isError && <p role="alert" className="form-error">The messages could not be loaded.</p>}
          <ul className="rows">
            {(discussions.data ?? []).map((message) => (
              <li key={message.id}>
                <Link className="row" to={`/commons/${message.channel.slug}?highlight=${message.id}`} onClick={() => setOpen(false)}>
                  <span className="row-main">
                    <span className="row-title clamp-3">{plainText(message.body)}</span>
                    <span className="row-meta">{message.user.name} in #{message.channel.slug}, {formatDateTime(message.created_at)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Drawer>
      )}
    </>
  );
}
