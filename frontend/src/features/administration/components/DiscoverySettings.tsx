import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { isSyntheticBeta } from "@/lib/syntheticBeta";
import { useBeaconInfo } from "../hooks/useAppSettings";

export function DiscoverySettings() {
  const { data: beacon, isLoading, isError, refetch } = useBeaconInfo();
  const beta = isSyntheticBeta();

  return (
    <section className="panel">
      <h2 className="section-title">Discovery by other institutions</h2>
      <p className="section-note">Both services cover only patients with a recorded, unexpired opt-in. They are switched on in the server configuration, not here.</p>
      {beta && <p role="note" className="notice" style={{ marginTop: 12 }}>Both are off in the synthetic beta, which has no outside connections.</p>}
      <div className="admin-discovery-block">
        <h3 className="form-label">Beacon</h3>
        <p className="section-note">Answers whether a variant has been seen here, as yes or no or a count, without naming anyone.</p>
        {isLoading && <div className="skeleton skeleton-text" />}
        {isError && <QueryErrorState compact message="The Beacon status did not load." onRetry={() => void refetch()} />}
        {beta && <p style={{ marginTop: 6 }}>Off.</p>}
        {beacon === null && <p style={{ marginTop: 6 }}>Off. Set <code className="mono">BEACON_ENABLED</code> to turn it on.</p>}
        {beacon && (
          <dl className="definition" style={{ marginTop: 8 }}>
            <dt>Status</dt><dd>On, open to the public</dd>
            <dt>Name</dt><dd>{beacon.name}</dd>
            <dt>Identifier</dt><dd className="mono">{beacon.id}</dd>
            <dt>Organization</dt><dd>{beacon.organization?.name}</dd>
            <dt>API version</dt><dd>{beacon.apiVersion}</dd>
            <dt>Address</dt><dd className="mono">/api/beacon</dd>
          </dl>
        )}
      </div>
      <div className="admin-discovery-block">
        <h3 className="form-label">Matchmaker Exchange</h3>
        <p className="section-note">Compares an undiagnosed patient’s features and genes with cases at partner sites. Searches start from a diagnostic odyssey.</p>
        <p style={{ marginTop: 6 }}>{beta ? "Off." : <>Controlled by <code className="mono">MME_ENABLED</code>. The server does not report its state here.</>}</p>
      </div>
    </section>
  );
}
