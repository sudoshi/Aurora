import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useImagingStats } from "../hooks/useImaging";

export function ImagingStatsBar() {
  const { data, isLoading, isError, isFetching, refetch } = useImagingStats();
  if (isLoading) return <div role="status" className="skeleton" style={{ height: 66 }} aria-label="Loading imaging totals" />;
  if (isError || !data) return <QueryErrorState compact message="Unable to load the imaging totals." onRetry={() => refetch()} isRetrying={isFetching} />;
  const items = [
    { label: "Studies", value: data.total_studies },
    { label: "Patients with imaging", value: data.persons_with_imaging },
    { label: "Measurements", value: data.total_measurements },
    { label: "AI features", value: data.total_features },
  ];
  return (
    <div className="figures imaging-stats" role="group" aria-label="Imaging totals">
      {items.map((i) => <div key={i.label} className="figure"><span className="figure-value">{(i.value ?? 0).toLocaleString()}</span><span className="figure-label">{i.label}</span></div>)}
    </div>
  );
}
