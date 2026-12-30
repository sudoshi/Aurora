export function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** Second-level headings, ignoring anything inside a code fence. */
export function pageHeadings(body: string): { id: string; text: string }[] {
  let fenced = false;
  return body.split("\n").flatMap((line) => {
    if (line.startsWith("```")) fenced = !fenced;
    const match = fenced ? null : /^## (.+)$/.exec(line);
    if (!match) return [];
    const text = match[1].replace(/[`*]/g, "").trim();
    return [{ id: slugify(text), text }];
  });
}
