import type { Theme } from "@/lib/theme";
import { useUiStore } from "@/stores/uiStore";

const THEMES: { value: Theme; label: string; text: string }[] = [
  { value: "night", label: "Night", text: "Dark surfaces, for reading rooms and dim offices" },
  { value: "day", label: "Day", text: "Light surfaces, for bright rooms and projectors" },
];

export function AppearanceTab() {
  const theme = useUiStore((s) => s.theme);
  const select = useUiStore((s) => s.chooseTheme);

  return (
    <fieldset style={{ minWidth: 0 }}>
      <legend className="section-title">Theme</legend>
      <p className="section-note" style={{ marginBottom: 14 }}>The choice is kept in this browser.</p>
      <div className="theme-choices">
        {THEMES.map(({ value, label, text }) => (
          <label key={value} className="theme-choice" data-theme={value}>
            <span className="theme-sample" aria-hidden="true"><span /><span /><span /></span>
            <span className="form-check"><input type="radio" name="theme" checked={theme === value} onChange={() => select(value)} />{label}</span>
            <span className="section-note">{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
