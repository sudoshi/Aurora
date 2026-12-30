import type { CSSProperties } from "react";
import { Link } from "react-router-dom";

export interface BarItem {
  label: string;
  /** Length of the bar, from 0 to 100. */
  percent: number;
  value: string;
  to?: string;
}

interface BarListProps {
  items: BarItem[];
  /** Width of the label column. */
  labelWidth?: number;
  color?: string;
}

/** Ranked bars with the value written beside each, so no axis or tooltip is needed. */
export function BarList({ items, labelWidth, color }: BarListProps) {
  const style = { ...(labelWidth ? { "--bar-label": `min(${labelWidth}px, 42%)` } : {}), ...(color ? { "--bar": color } : {}) } as CSSProperties;
  return (
    <ul className="bar-list" style={style}>
      {items.map((item) => {
        const content = (
          <>
            <span>{item.label}</span>
            <span className="bar-track"><span className="bar-fill" style={{ width: `${Math.min(100, Math.max(0, item.percent))}%` }} /></span>
            <span className="bar-value">{item.value}</span>
          </>
        );
        return <li key={item.label}>{item.to ? <Link className="bar-row" to={item.to}>{content}</Link> : <div className="bar-row">{content}</div>}</li>;
      })}
    </ul>
  );
}
