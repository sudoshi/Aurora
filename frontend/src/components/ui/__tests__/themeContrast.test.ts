/// <reference types="node" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Check base surfaces independently of shadows. Browser scans cover the
// resulting components, including blended badges and local overrides.
const tokens = readFileSync(resolve(import.meta.dirname, "../../../styles/tokens.css"), "utf8");
const surfaces = ["--bg-canvas", "--bg-surface", "--bg-surface-elevated", "--bg-surface-hover", "--bg-well", "--bg-well-deep"];
const text = ["--text-primary", "--text-secondary", "--text-muted", "--text-ghost", "--primary", "--accent", "--info", "--success", "--warning", "--critical"];

function luminance(hex: string) {
  const [red, green, blue] = [0, 2, 4].map(index => {
    const v = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

describe.each(["night", "day"])("%s workstation palette", theme => {
  const block = tokens.split(`:root[data-theme='${theme}']`)[1].split("}")[0];
  const colors = new Map(Array.from(block.matchAll(/(--[a-z-]+):\s*#([0-9a-f]{6});/gi),
    ([, name, hex]) => [name, luminance(hex)] as const));
  function check(foreground: string, background: string, threshold: number) {
    const a = colors.get(foreground);
    const b = colors.get(background);
    if (a === undefined || b === undefined) throw new Error(`Missing solid color in ${foreground} on ${background}`);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    expect(ratio, `${foreground} on ${background}`).toBeGreaterThanOrEqual(threshold);
  }

  it.each(surfaces)("keeps text and controls legible on %s", surface => {
    for (const color of text) check(color, surface, 4.5);
    for (const edge of ["--border-control", "--focus"]) check(edge, surface, 3);
  });

  it("keeps primary button labels legible at rest and on hover", () => {
    check("--on-primary", "--primary", 4.5);
    check("--on-primary", "--primary-hover", 4.5);
  });
});
