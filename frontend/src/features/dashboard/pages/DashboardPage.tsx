import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { RecordSpectrum } from "@/components/charts/RecordSpectrum";
import { mergeActivity } from "@/components/charts/spectrum";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { useRoster, useWorkspaceOverview, type RosterPatient, type WorkspaceOverview } from "@/features/workspace/api";
import { formatDate, formatDateTime, humanize, relativeDay } from "@/lib/dates";
import { useAuthStore } from "@/stores/authStore";

function Figures({ counts }: { counts: WorkspaceOverview["counts"] }) {
  const items: { label: string; value: number; to: string }[] = [
    { label: "Patients", value: counts.patients, to: "/profiles" },
    { label: "Open cases", value: counts.open_cases, to: "/cases" },
    { label: "Upcoming sessions", value: counts.upcoming_sessions, to: "/sessions" },
    { label: "Decisions awaiting you", value: counts.needs_my_vote, to: "/decisions" },
    { label: "Open flags", value: counts.open_flags, to: "/profiles?show=flagged" },
    { label: "Reanalysis alerts", value: counts.new_alerts, to: "/kb-alerts" },
    { label: "Open odysseys", value: counts.open_odysseys, to: "/rare-disease" },
    { label: "Variants", value: counts.variants, to: "/genomics" },
    { label: "Imaging studies", value: counts.imaging_studies, to: "/imaging" },
  ];
  return (
    <nav className="figures" aria-label="Workspace totals">
      {items.map((item) => (
        <Link key={item.label} to={item.to} className="figure">
          <span className="figure-value">{item.value.toLocaleString()}</span>
          <span className="figure-label">{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}

function DueList({ overview }: { overview: WorkspaceOverview }) {
  const items = [
    ...overview.tasks.map((t) => ({
      key: `t${t.id}`, title: t.title, due: t.due_date, note: `${t.first_name} ${t.last_name}`, to: `/profiles/${t.patient_id}`,
      priority: t.priority === "normal" || t.priority === "low" ? null : t.priority,
    })),
    ...overview.follow_ups.map((f) => ({
      key: `f${f.id}`, title: f.title, due: f.due_date, note: "Follow-up from a decision", to: `/cases/${f.case_id}?tab=decisions`, priority: null,
    })),
  ].sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));

  return (
    <section className="panel panel-flush" aria-labelledby="due-title">
      <div className="section-head"><h2 className="section-title" id="due-title">Tasks and follow-up</h2><span className="section-note">{items.length ? "Soonest first" : ""}</span></div>
      {items.length === 0 ? <p className="panel-empty">Nothing is due. Tasks you add in a patient record appear here.</p> : (
        <ul className="rows">
          {items.map((item) => {
            const due = relativeDay(item.due);
            return (
              <li key={item.key}>
                <Link className="row" to={item.to}>
                  <span className="row-main"><span className="row-title">{item.title}</span><span className="row-meta">{item.note}</span></span>
                  <StateBadge value={item.priority} />
                  <span className={due.overdue ? "due is-overdue" : "due"}>{due.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Votes({ votes }: { votes: WorkspaceOverview["votes_needed"] }) {
  return (
    <section className="panel panel-flush" aria-labelledby="votes-title">
      <div className="section-head"><h2 className="section-title" id="votes-title">Awaiting your vote</h2><Link className="link" to="/decisions">All decisions</Link></div>
      {votes.length === 0 ? <p className="panel-empty">No open recommendation needs your vote.</p> : (
        <ul className="rows">
          {votes.map((vote) => (
            <li key={vote.id}>
              <Link className="row" to={`/decisions?open=${vote.id}`}>
                <span className="row-main">
                  <span className="row-title">{vote.recommendation}</span>
                  <span className="row-meta">{[vote.clinical_case?.title, humanize(vote.decision_type)].filter(Boolean).join(", ")}</span>
                </span>
                {vote.urgency !== "routine" && <StateBadge value={vote.urgency} />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Sessions({ sessions }: { sessions: WorkspaceOverview["sessions"] }) {
  return (
    <section className="panel panel-flush" aria-labelledby="sessions-title">
      <div className="section-head"><h2 className="section-title" id="sessions-title">Sessions</h2><Link className="link" to="/sessions">All sessions</Link></div>
      {sessions.length === 0 ? <p className="panel-empty">No session is scheduled. <Link className="link" to="/sessions?new=1">Schedule one</Link></p> : (
        <ul className="rows">
          {sessions.map((s) => (
            <li key={s.id}>
              <Link className="row" to={`/sessions/${s.id}`}>
                <span className="row-main">
                  <span className="row-title">{s.title}</span>
                  <span className="row-meta">{formatDateTime(s.scheduled_at)}, {s.duration_minutes} min, {s.session_cases_count} {s.session_cases_count === 1 ? "case" : "cases"}</span>
                </span>
                {s.status === "live" && <StateBadge value="live" />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const URGENCY_ORDER: Record<string, number> = { emergent: 0, urgent: 1, routine: 2 };

function Questions({ roster }: { roster: RosterPatient[] }) {
  const open = roster
    .flatMap((p) => (p.case && !["closed", "archived"].includes(p.case.status) ? [{ patient: p, record: p.case }] : []))
    .sort((a, b) => (URGENCY_ORDER[a.record.urgency] ?? 3) - (URGENCY_ORDER[b.record.urgency] ?? 3));
  return (
    <section className="panel panel-flush" aria-labelledby="questions-title">
      <div className="section-head"><h2 className="section-title" id="questions-title">Open clinical questions</h2><Link className="link" to="/cases">All cases</Link></div>
      {open.length === 0 ? <p className="panel-empty">No case is open. <Link className="link" to="/cases?new=1">Start one</Link></p> : (
        <ul className="rows">
          {open.slice(0, 10).map(({ patient, record }) => (
            <li key={record.id}>
              <Link className="row" to={`/cases/${record.id}`}>
                <span className="row-main">
                  <span className="row-title">{record.clinical_question || record.title}</span>
                  <span className="row-meta">{patient.first_name} {patient.last_name}, {patient.primary_condition ?? "no diagnosis recorded"}</span>
                </span>
                {record.urgency !== "routine" && <StateBadge value={record.urgency} />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DashboardPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const overview = useWorkspaceOverview();
  const roster = useRoster();
  const activity = useMemo(() => mergeActivity((roster.data ?? []).map((p) => p.activity)), [roster.data]);

  return (
    <div className="stack">
      <header className="page-header">
        <div>
          <h1 className="page-title">Today</h1>
          <p className="page-subtitle">
            {formatDate(new Date().toISOString(), { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
            {user?.name ? `, signed in as ${user.name}` : ""}
          </p>
        </div>
        <div className="page-actions">
          <Link className="btn btn-secondary" to="/sessions?new=1">Schedule session</Link>
          <Link className="btn btn-primary" to="/cases?new=1">New case</Link>
        </div>
      </header>

      {overview.isError && <QueryErrorState message="Unable to load today's work. Please try again." onRetry={() => overview.refetch()} isRetrying={overview.isFetching} />}
      {overview.data ? <Figures counts={overview.data.counts} /> : overview.isLoading && <div className="skeleton" style={{ height: 68 }} />}

      {roster.isError && <QueryErrorState message="Unable to load patient records. Please try again." onRetry={() => roster.refetch()} isRetrying={roster.isFetching} />}
      {roster.data && (
        <div className="panel">
          <RecordSpectrum activity={activity} title={`Records for all ${roster.data.length} patients`} onLane={(lane) => navigate(`/profiles?has=${lane}`)} />
        </div>
      )}

      <div className="halves">
        <div className="stack">
          {roster.data && <Questions roster={roster.data} />}
        </div>
        <div className="stack">
          {overview.data && <><Sessions sessions={overview.data.sessions} /><Votes votes={overview.data.votes_needed} /><DueList overview={overview.data} /></>}
        </div>
      </div>
    </div>
  );
}
