import { useMemo, useState } from "react";
import {
  AlarmClock, ArrowUpRight, BellRing, CalendarDays, CalendarPlus, ClipboardList, Dna, FileQuestion,
  Flag, FolderOpen, ListChecks, Microscope, Plus, ScanLine, Users, Vote, type LucideIcon,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { RecordSpectrum } from "@/components/charts/RecordSpectrum";
import { mergeActivity } from "@/components/charts/spectrum";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { StateBadge } from "@/components/ui/StateBadge";
import { useRoster, useWorkspaceOverview, type RosterPatient, type WorkspaceOverview } from "@/features/workspace/api";
import { usePatientLabels } from "@/features/workspace/usePatientLabels";
import { formatDate, formatDateTime, humanize, relativeDay } from "@/lib/dates";
import { patientIdentifier, patientName } from "@/lib/patientLabel";
import { useAuthStore } from "@/stores/authStore";

function Figures({ counts }: { counts: WorkspaceOverview["counts"] }) {
  const items: { label: string; value: number; to: string; icon: LucideIcon; review?: boolean }[] = [
    { label: "Patients", value: counts.patients, icon: Users, to: "/profiles" },
    { label: "Open cases", value: counts.open_cases, icon: FolderOpen, to: "/cases" },
    { label: "Upcoming sessions", value: counts.upcoming_sessions, icon: CalendarDays, to: "/sessions" },
    { label: "Decisions awaiting you", value: counts.needs_my_vote, icon: Vote, review: true, to: "/decisions?view=mine" },
    { label: "Open flags", value: counts.open_flags, icon: Flag, review: true, to: "/profiles?show=flagged" },
    { label: "Reanalysis alerts", value: counts.new_alerts, icon: BellRing, review: true, to: "/kb-alerts" },
    { label: "Open odysseys", value: counts.open_odysseys, icon: Microscope, to: "/rare-disease" },
    { label: "Variants", value: counts.variants, icon: Dna, to: "/genomics" },
    { label: "Imaging studies", value: counts.imaging_studies, icon: ScanLine, to: "/imaging" },
  ];
  return (
    <nav className="figures workspace-totals" aria-label="Workspace totals"
      data-wide={items.some(item => item.value.toLocaleString().length > 5) || undefined}>
      {items.map((item) => (
        <Link key={item.label} to={item.to} className="figure" data-review={item.review && item.value > 0 || undefined}>
          <item.icon size={16} aria-hidden="true" />
          <span className="figure-value">{item.value.toLocaleString()}</span>
          <span className="figure-label">{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}

function DueList({ overview }: { overview: WorkspaceOverview }) {
  const nameOf = usePatientLabels();
  const items = [
    ...overview.tasks.map((t) => ({
      key: `t${t.id}`, title: t.title, due: t.due_date, note: nameOf(t.patient_id, t), to: `/profiles/${t.patient_id}`,
      priority: t.priority === "normal" || t.priority === "low" ? null : t.priority,
    })),
    ...overview.follow_ups.map((f) => ({
      key: `f${f.id}`, title: f.title, due: f.due_date, note: "Follow-up from a decision", to: `/cases/${f.case_id}?tab=decisions`, priority: null,
    })),
  ].sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));

  const total = overview.counts.open_tasks + overview.counts.open_follow_ups;
  return (
    <section className="panel panel-flush queue queue-due" aria-labelledby="due-title">
      <div className="section-head"><h2 className="section-title" id="due-title"><ClipboardList aria-hidden="true" size={17} />Tasks and follow-up</h2><span className="section-note">{items.length ? "Soonest first" : ""}</span>
        {total > items.length && <span className="section-note">{items.length} of {total} open</span>}</div>
      {items.length === 0 ? <p className="panel-empty">{total > 0 ? "Open items could not be listed." : "Nothing is due. Tasks you add in a patient record appear here."}</p> : (
        <ul className="rows">
          {items.map((item) => {
            const due = relativeDay(item.due);
            return (
              <li key={item.key}>
                <Link className="row" to={item.to} data-overdue={due.overdue || undefined}>
                  <span className="row-main"><span className="row-title">{item.title}</span><span className="row-meta">{item.note}</span></span>
                  <StateBadge value={item.priority} />
                  {due.overdue && <AlarmClock aria-hidden="true" size={16} className="overdue-icon" />}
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

function Votes({ votes, total }: { votes: WorkspaceOverview["votes_needed"]; total: number }) {
  return (
    <section className="panel panel-flush queue queue-votes" aria-labelledby="votes-title">
      <div className="section-head"><h2 className="section-title" id="votes-title"><ListChecks aria-hidden="true" size={17} />Awaiting your vote</h2>
        {total > votes.length && <span className="section-note">Newest {votes.length} of {total}</span>}
        <Link className="link" to="/decisions">All decisions <ArrowUpRight size={13} aria-hidden="true" /></Link></div>
      {votes.length === 0 ? <p className="panel-empty">{total > 0 ? "The open recommendations could not be listed." : "No open recommendation needs your vote."}</p> : (
        <ul className="rows">
          {votes.map((vote) => (
            <li key={vote.id}>
              <Link className="row" to={`/decisions?open=${vote.id}`} data-urgency={vote.urgency}>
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

function Sessions({ sessions, total }: { sessions: WorkspaceOverview["sessions"]; total: number }) {
  return (
    <section className="panel panel-flush queue queue-sessions" aria-labelledby="sessions-title">
      <div className="section-head"><h2 className="section-title" id="sessions-title"><CalendarDays aria-hidden="true" size={17} />Sessions</h2>
        {total > sessions.length && <span className="section-note">{sessions.length} of {total} upcoming</span>}
        <Link className="link" to="/sessions">All sessions <ArrowUpRight size={13} aria-hidden="true" /></Link></div>
      {sessions.length === 0 ? <p className="panel-empty">{total > 0 ? "Upcoming sessions could not be listed." : "No session is scheduled."} <Link className="link" to="/sessions?new=1">Schedule one</Link></p> : (
        <ul className="rows">
          {sessions.map((s) => (
            <li key={s.id}>
              <Link className="row" to={`/sessions/${s.id}`} data-live={s.status === "live" || undefined}>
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
  const [priorityOnly, setPriorityOnly] = useState(false);
  const open = roster
    .flatMap((p) => (p.case && !["closed", "archived"].includes(p.case.status) ? [{ patient: p, record: p.case }] : []))
    .sort((a, b) => (URGENCY_ORDER[a.record.urgency] ?? 3) - (URGENCY_ORDER[b.record.urgency] ?? 3));
  const priority = open.filter(({ record }) => ["emergent", "urgent"].includes(record.urgency));
  const filtered = priorityOnly ? priority : open;
  const [limit, setLimit] = useState(10);
  return (
    <section className="panel panel-flush queue queue-questions" aria-labelledby="questions-title">
      <div className="section-head"><h2 className="section-title" id="questions-title"><FileQuestion aria-hidden="true" size={17} />Open clinical questions</h2>
        {open.length > 0 && (
          <button type="button" className="filter-chip" aria-pressed={priorityOnly} onClick={() => { setPriorityOnly(!priorityOnly); setLimit(10); }}>
            <Flag size={13} aria-hidden="true" /> Urgent or emergent <span className="tab-count">{priority.length}</span>
          </button>
        )}
        <Link className="link" to="/cases">All cases</Link>
      </div>
      {open.length === 0 ? <p className="panel-empty">No open case is linked to this roster. <Link className="link" to="/cases?new=1">Start one</Link></p> : !filtered.length ? (
        <p role="status" className="panel-empty">No urgent or emergent questions in this roster.</p>
      ) : (
        <ul className="rows">
          {filtered.slice(0, limit).map(({ patient, record }) => (
            <li key={record.id}>
              <Link className="row" to={`/cases/${record.id}`} data-urgency={record.urgency}>
                <span className="queue-id mono">{patientIdentifier(patient)}</span>
                <span className="row-main">
                  <span className="row-title">{record.clinical_question || record.title}</span>
                  <span className="row-meta">{patientName(patient)}, {patient.primary_condition ?? "no diagnosis recorded"}</span>
                </span>
                {record.urgency !== "routine" && <StateBadge value={record.urgency} />}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {filtered.length > limit && (
        <div className="queue-more">
          <span className="section-note" role="status">Showing {limit} of {filtered.length} roster questions</span>
          <button type="button" className="link" onClick={() => setLimit((value) => value + 10)}>Show more</button>
        </div>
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
    <div className="stack today">
      <header className="page-header">
        <div>
          <h1 className="page-title">Today</h1>
          <p className="page-subtitle">
            {formatDate(new Date().toISOString(), { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
            {user?.name ? `, signed in as ${user.name}` : ""}
          </p>
        </div>
        <div className="page-actions">
          <Link className="btn btn-secondary" to="/sessions?new=1"><CalendarPlus size={16} aria-hidden="true" />Schedule session</Link>
          <Link className="btn btn-primary" to="/cases?new=1"><Plus size={17} aria-hidden="true" />New case</Link>
        </div>
      </header>

      {overview.isError && <QueryErrorState message="Unable to load today's work. Please try again." onRetry={() => overview.refetch()} isRetrying={overview.isFetching} />}
      {overview.data ? <Figures counts={overview.data.counts} /> : overview.isLoading && <div className="skeleton" style={{ height: 68 }} />}

      {roster.isError && <QueryErrorState message="Unable to load patient records. Please try again." onRetry={() => roster.refetch()} isRetrying={roster.isFetching} />}
      <div className="today-grid">
        {roster.data && (
          <div className="stack">
            <Questions roster={roster.data} />
            {Object.values(activity).some((months) => Object.keys(months).length > 0) && (
              <div className="panel today-chart">
                <RecordSpectrum activity={activity} title={`Records for all ${roster.data.length} patients`} onLane={(lane) => navigate(`/profiles?has=${lane}`)} />
              </div>
            )}
          </div>
        )}
        {overview.data && (
          <div className="stack">
            <Sessions sessions={overview.data.sessions} total={overview.data.counts.upcoming_sessions} />
            <Votes votes={overview.data.votes_needed} total={overview.data.counts.needs_my_vote} />
            <DueList overview={overview.data} />
          </div>
        )}
      </div>
    </div>
  );
}
