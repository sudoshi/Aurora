import type { CapabilityStatus } from "./content";

export const STATUS_TEXT: Record<CapabilityStatus, { label: string; meaning: string }> = {
  available: { label: "Available", meaning: "Works in this synthetic beta" },
  limited: { label: "Limited", meaning: "Works, with a restriction the handbook states" },
  disconnected: { label: "Disconnected", meaning: "Built, but its external service is switched off here" },
};
