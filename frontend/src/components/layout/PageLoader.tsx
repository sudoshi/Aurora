export function PageLoader() {
  return (
    <div className="stack" role="status" aria-label="Loading the page">
      <div className="skeleton skeleton-heading" />
      <div className="skeleton skeleton-card" />
    </div>
  );
}
