interface MixedCheckboxProps {
  label: string;
  checked: boolean;
  mixed: boolean;
  onChange: () => void;
}

/** A checkbox that can also show "some of these". */
export function MixedCheckbox({ label, checked, mixed, onChange }: MixedCheckboxProps) {
  return <input type="checkbox" aria-label={label} checked={checked} ref={(input) => { if (input) input.indeterminate = mixed; }} onChange={onChange} />;
}
