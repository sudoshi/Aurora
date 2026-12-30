import type { Theme } from "@/lib/theme";
import { useUiStore } from "@/stores/uiStore";

const THEMES: { value: Theme; label: string; tag: string; text: string }[] = [
  { value: "night", label: "Night", tag: "Obsidian", text: "Dark surfaces, for reading rooms and dim offices" },
  { value: "day", label: "Day", tag: "Ceramic", text: "Light surfaces, for bright rooms and projectors" },
];

export function AppearanceTab() {
  const theme = useUiStore((s) => s.theme);
  const select = useUiStore((s) => s.chooseTheme);

  return (
    <section className="panel settings-card">
      <fieldset className="theme-fieldset">
        <legend className="section-title">Theme</legend>
        <p className="section-note" style={{ marginTop: 4, marginBottom: 14 }}>The choice is kept in this browser.</p>
        <div className="theme-choices">
          {THEMES.map(({ value, label, tag, text }) => (
            <label key={value} className="theme-choice" data-theme={value}>
              <span className="theme-sample" aria-hidden="true">
                <span className="theme-sample-rail"><i /><i /><i /></span>
                <span className="theme-sample-main">
                  <span className="theme-sample-card">
                    <span className="theme-sample-bar" />
                    <span className="theme-sample-bar is-muted" />
                  </span>
                  <span className="theme-sample-well">
                    <span className="theme-sample-pill" />
                    <span className="theme-sample-dot" />
                  </span>
                </span>
              </span>
              <span className="theme-choice-title">
                <span className="form-check"><input type="radio" name="theme" checked={theme === value} onChange={() => select(value)} />{label}</span>
                <span className="theme-choice-tag">{tag}</span>
              </span>
              <span className="section-note">{text}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </section>
  );
}
