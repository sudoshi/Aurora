export function Initials({ name, small = false }: { name: string; small?: boolean }) {
  const letters = name
    .replace(/^(Dr|Prof|Mr|Ms|Mrs)\.?\s+/i, "")
    .split(/\s+/)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase()
    .slice(0, 2);
  return <span className={small ? "initials initials-sm" : "initials"} aria-hidden="true">{letters || "?"}</span>;
}
