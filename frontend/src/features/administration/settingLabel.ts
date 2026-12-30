const ACRONYMS = new Set(["url", "uri", "id", "dn", "idp", "sp", "sso", "slo", "acs", "ssl", "tls", "pkce"]);

/** "idp_sso_url" → "IDP SSO URL"; "bind_password" → "Bind password". */
export function settingLabel(key: string): string {
  const text = key.split("_").map((word) => (ACRONYMS.has(word) ? word.toUpperCase() : word)).join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
