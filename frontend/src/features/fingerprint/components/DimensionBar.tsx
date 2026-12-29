import { cn } from "@/lib/utils";

interface DimensionBarProps {
  label: string;
  value: number | null;
  color: string;
  className?: string;
}

export function DimensionBar({ label, value, color, className }: DimensionBarProps) {
  const hasValue = typeof value === "number" && Number.isFinite(value);
  const clamped = hasValue ? Math.min(1, Math.max(0, value)) : 0;
  const percent = hasValue ? Math.round(clamped * 100) : 0;

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <span className="text-xs text-[var(--text-muted)] w-20 shrink-0 truncate">{label}</span>
      <div className="flex-1 h-2 rounded-full bg-[#1C1C48] overflow-hidden">
        {hasValue && (
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${percent}%`, backgroundColor: color }}
          />
        )}
      </div>
      <span
        className="text-xs font-mono w-10 text-right"
        style={{ color: hasValue ? color : "#9AA3BA" }}
      >
        {hasValue ? `${percent}%` : "N/A"}
      </span>
    </div>
  );
}
