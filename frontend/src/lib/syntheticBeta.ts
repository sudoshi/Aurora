/**
 * Returns true only in opt-in isolated synthetic beta builds where
 * `VITE_SYNTHETIC_BETA=true` is set at build time.
 *
 * Standard builds leave this false so normal registration and auth flows remain
 * unchanged.
 */
export function isSyntheticBeta(): boolean {
  return import.meta.env.VITE_SYNTHETIC_BETA === "true";
}

/** True when a language model can answer. A synthetic beta has one only if it was connected at build time. */
export function isAiConnected(): boolean {
  return !isSyntheticBeta() || import.meta.env.VITE_AI_CONNECTED === "true";
}
