import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { apiErrorMessage } from "@/lib/api-error";
import type { Channel, ChannelMember } from "../../types";
import { useArchiveChannel, useRemoveMember, useUpdateChannel, useUpdateNotificationPreference } from "../../api";

const PREFERENCES = [
  { value: "all", label: "Every message" },
  { value: "mentions", label: "Mentions and replies to me" },
  { value: "none", label: "Nothing" },
] as const;

export function ChannelSettings({ channel, currentMember }: { channel: Channel; currentMember?: ChannelMember }) {
  const { slug } = channel;
  const navigate = useNavigate();
  const preference = useUpdateNotificationPreference();
  const leave = useRemoveMember();
  const archive = useArchiveChannel();
  const [confirming, setConfirming] = useState<"archive" | "leave" | null>(null);
  const manages = currentMember !== undefined && currentMember.role !== "member";
  const toGeneral = () => navigate("/commons/general");
  const pending = archive.isPending || leave.isPending;
  const error = archive.error ?? leave.error;

  function confirm() {
    // The panel stays open on the next channel, so an open dialog would then name that one.
    const done = { onSuccess: () => { setConfirming(null); toGeneral(); } };
    if (confirming === "archive") archive.mutate(slug, done);
    else if (currentMember) leave.mutate({ slug, memberId: currentMember.id }, done);
  }

  return (
    <div className="stack">
      {currentMember ? (
        <fieldset>
          <legend className="form-label">Notify me about</legend>
          {PREFERENCES.map(({ value, label }) => (
            <label key={value} className="form-check" style={{ padding: "3px 0" }}>
              <input type="radio" name="channel-notifications" checked={currentMember.notification_preference === value} onChange={() => preference.mutate({ slug, memberId: currentMember.id, preference: value })} />{label}
            </label>
          ))}
        </fieldset>
      ) : <p className="section-note">Join the channel to choose its notifications and see unread counts.</p>}
      {manages ? <DetailsForm key={channel.id} channel={channel} /> : (
        <p className="section-note">{channel.visibility === "public" ? "Everyone in the workspace can read this channel." : "Only the members can read this channel."} Its owner can change the name and description.</p>
      )}
      {currentMember && channel.type !== "dm" && (
        <div className="toolbar">
          <Button size="sm" onClick={() => setConfirming("leave")}>Leave channel</Button>
          {manages && <Button size="sm" variant="danger" onClick={() => setConfirming("archive")}>Archive channel</Button>}
        </div>
      )}
      <Modal
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title={confirming === "archive" ? "Archive channel" : "Leave channel"}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(null)}>Cancel</Button>
            <Button variant="danger" disabled={pending} onClick={confirm}>{confirming === "archive" ? "Archive" : "Leave"}</Button>
          </>
        }
      >
        <p>{confirming === "archive"
          ? `#${slug} leaves everyone's channel list. Its messages are kept, and anyone who manages it can restore it from Archived channels.`
          : channel.visibility === "public" ? `You can join #${slug} again at any time.` : `#${slug} is private. Someone who manages it has to add you again.`}</p>
        {error && <p role="alert" className="form-error">{apiErrorMessage(error, "That did not work. Try again.")}</p>}
      </Modal>
    </div>
  );
}

function DetailsForm({ channel }: { channel: Channel }) {
  const update = useUpdateChannel();
  const [name, setName] = useState(channel.name);
  const [description, setDescription] = useState(channel.description ?? "");
  const [visibility, setVisibility] = useState(channel.visibility);

  function save(event: FormEvent) {
    event.preventDefault();
    update.mutate({ slug: channel.slug, payload: { name: name.trim(), description: description.trim(), visibility } });
  }

  return (
    <form onSubmit={save} onChange={() => update.reset()}>
      <div className="form-group">
        <label className="form-label" htmlFor="settings-name">Name</label>
        <input id="settings-name" className="form-input" maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
        <p className="form-helper">The address stays #{channel.slug}.</p>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="settings-description">Description</label>
        <textarea id="settings-description" className="form-input form-textarea" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="settings-visibility">Who can read it</label>
        <select id="settings-visibility" className="form-input form-select" value={visibility} onChange={(event) => setVisibility(event.target.value === "private" ? "private" : "public")}>
          <option value="public">Everyone in the workspace</option>
          <option value="private">Only members</option>
        </select>
      </div>
      <div className="toolbar">
        <Button type="submit" size="sm" variant="primary" disabled={update.isPending || !name.trim()}>{update.isPending ? "Saving" : "Save"}</Button>
        {update.isSuccess && <span role="status" className="section-note">Saved</span>}
      </div>
      {update.isError && <p role="alert" className="form-error">{apiErrorMessage(update.error, "The changes were not saved. Try again.")}</p>}
    </form>
  );
}
