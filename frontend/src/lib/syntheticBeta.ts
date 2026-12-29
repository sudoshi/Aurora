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
