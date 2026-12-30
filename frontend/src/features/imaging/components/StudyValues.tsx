import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { useStudyMeasurements } from "../hooks/useImaging";
import { formatValue, measurementTypeName } from "../lib/labels";

/** The measurements of one study as a short list. */
export function StudyValues({ studyId }: { studyId: number }) {
  const { data, isLoading, isError, isFetching, refetch } = useStudyMeasurements(studyId);
  if (isLoading) return <div role="status" className="skeleton skeleton-text" aria-label="Loading measurements" />;
  if (isError) return <QueryErrorState compact message="Unable to load the measurements." onRetry={() => refetch()} isRetrying={isFetching} />;
  if (!data?.length) return <p className="section-note">No measurement is recorded for this study.</p>;
  return (
    <dl className="definition">
      {data.map((m) => [
        <dt key={`${m.id}n`}>{measurementTypeName(m.measurement_name)}{m.target_lesion_number ? ` ${m.target_lesion_number}` : ""}</dt>,
        <dd key={m.id} className="num">{formatValue(m.value_as_number)} {m.unit}{m.source === "computed" ? ", AI or computed" : ""}</dd>,
      ])}
    </dl>
  );
}
