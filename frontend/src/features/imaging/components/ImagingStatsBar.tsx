import { ScanLine, Brain, Users } from "lucide-react";
import { useImagingStats } from "../hooks/useImaging";

const MODALITY_COLORS: Record<string, string> = {
  CT: "bg-blue-400/15 text-blue-400",
  MR: "bg-[#A78BFA]/15 text-[#A78BFA]",
  PT: "bg-orange-400/15 text-orange-400",
  US: "bg-[#2DD4BF]/15 text-[#2DD4BF]",
  CR: "bg-[#7A8298]/15 text-[#7A8298]",
  DX: "bg-[#7A8298]/15 text-[#7A8298]",
  MG: "bg-pink-400/15 text-pink-400",
};

export function ModalityBadge({ modality }: { modality: string | null }) {
  if (!modality) return <span className="text-[var(--text-muted)] text-sm">--</span>;
  const cls = MODALITY_COLORS[modality] ?? "bg-[#1C1C48] text-[#B4BAC8]";
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold ${cls}`}>
      {modality}
    </span>
  );
}

export function StudyStatusBadge({ status }: { status: string }) {
  const cls =
    status === "indexed" || status === "processed"
      ? "bg-[#2DD4BF]/15 text-[#2DD4BF]"
      : status === "error"
        ? "bg-[#F0607A]/15 text-[#F0607A]"
        : "bg-[#1C1C48] text-[#B4BAC8]";
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${cls}`}>
      {status}
    </span>
  );
}

export function ImagingStatsBar() {
  const { data: stats, isLoading } = useImagingStats();

  const items = [
    { label: "Total Studies", value: stats?.total_studies ?? 0, icon: ScanLine, color: "#60A5FA" },
    { label: "AI Features", value: stats?.total_features ?? 0, icon: Brain, color: "#A78BFA" },
    {
      label: "Persons with Imaging",
      value: stats?.persons_with_imaging ?? 0,
      icon: Users,
      color: "#2DD4BF",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      {items.map((item) => (
        <div
          key={item.label}
          className="flex items-center gap-3 rounded-lg border border-[#1C1C48] bg-[#10102A] px-4 py-3"
        >
          <div
            className="flex items-center justify-center w-8 h-8 rounded-md flex-shrink-0"
            style={{ backgroundColor: `${item.color}18` }}
          >
            <item.icon size={16} style={{ color: item.color }} aria-hidden="true" />
          </div>
          <div>
            <p
              className="text-lg font-semibold font-['IBM_Plex_Mono',monospace]"
              style={{ color: item.color }}
            >
              {isLoading ? "--" : item.value?.toLocaleString() ?? "0"}
            </p>
            <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
              {item.label}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
