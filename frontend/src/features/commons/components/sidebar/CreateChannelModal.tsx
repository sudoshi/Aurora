import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import { useCreateChannel } from "../../api";

function toSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/[\s-]+/g, "-").slice(0, 100);
}

export function CreateChannelModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const create = useCreateChannel();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const slug = toSlug(name);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!slug) return;
    create.mutate({ name: name.trim(), slug, description: description.trim() || undefined, visibility }, {
      onSuccess: (channel) => {
        navigate(`/commons/${channel.slug}`);
        onClose();
      },
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="New channel"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="create-channel-form" variant="primary" disabled={!slug || create.isPending}>{create.isPending ? "Creating" : "Create channel"}</Button>
        </>
      }
    >
      <form id="create-channel-form" onSubmit={submit}>
        <div className="form-group">
          <label className="form-label" htmlFor="channel-name">Name</label>
          <input id="channel-name" autoFocus maxLength={100} className="form-input" value={name} onChange={(event) => setName(event.target.value)} placeholder="data-quality" />
          {slug && <p className="form-helper">People will see it as #{slug}.</p>}
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="channel-description">What it is for</label>
          <textarea id="channel-description" className="form-input form-textarea" rows={2} value={description} onChange={(event) => setDescription(event.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="channel-visibility">Who can read it</label>
          <select id="channel-visibility" className="form-input form-select" value={visibility} onChange={(event) => setVisibility(event.target.value === "private" ? "private" : "public")}>
            <option value="public">Everyone in the workspace</option>
            <option value="private">Only people you add</option>
          </select>
        </div>
        {create.isError && <p role="alert" className="form-error">{apiErrorMessage(create.error, "The channel could not be created. Try again.")}</p>}
      </form>
    </Modal>
  );
}
