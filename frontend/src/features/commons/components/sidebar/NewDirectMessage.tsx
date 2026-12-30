import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { PersonPicker } from "@/features/cases/components/PersonPicker";
import { usePeopleSearch } from "@/features/collaboration/hooks/usePeopleSearch";

/** Starts a conversation with any colleague, online or not. */
export function NewDirectMessage({ onClose, onChoose }: { onClose: () => void; onChoose: (userId: number) => void }) {
  const [query, setQuery] = useState("");
  const results = usePeopleSearch(query);
  return (
    <Modal open onClose={onClose} title="New message" size="sm">
      <PersonPicker id="new-dm-person" label="To" selected={null} query={query} onQuery={setQuery} results={results}
        onSelect={(person) => { if (person) onChoose(person.id); }} />
      <p className="form-helper">Choose a colleague to open your conversation.</p>
    </Modal>
  );
}
