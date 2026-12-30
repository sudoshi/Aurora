<?php

namespace App\Services;

use App\Models\CaseTeamMember;
use App\Models\Clinical\ClinicalPatient;
use App\Models\ClinicalCase;
use App\Models\Decision;
use App\Models\Session;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Read-only aggregates for the workspace home and the patient roster, so those
 * screens do not need one request per patient.
 */
class WorkspaceOverviewService
{
    /** Record type => [table, date column]. */
    private const LANES = [
        'condition' => ['clinical.conditions', 'onset_date'],
        'medication' => ['clinical.medications', 'start_date'],
        'procedure' => ['clinical.procedures', 'performed_date'],
        'measurement' => ['clinical.measurements', 'measured_at'],
        'observation' => ['clinical.observations', 'observed_at'],
        'visit' => ['clinical.visits', 'admission_date'],
        'note' => ['clinical.clinical_notes', 'authored_at'],
        'imaging' => ['clinical.imaging_studies', 'study_date'],
        'genomic' => ['clinical.genomic_variants', null],
    ];

    private const LIST_LIMIT = 8;

    /** @return array<string, mixed> */
    public function overview(User $user): array
    {
        $caseIds = ClinicalCase::accessibleTo($user)->select('id')->toBase();
        $openDecisions = Decision::visibleTo($user)->inOpenableCase()->whereIn('status', ['proposed', 'under_review']);
        $needsVote = (clone $openDecisions)->whereDoesntHave('votes', fn ($q) => $q->where('user_id', $user->id));
        if (! $user->hasRole(['admin', 'super-admin'])) {
            // Observers follow a case without voting on it.
            $needsVote->whereNotIn('case_id', CaseTeamMember::where('user_id', $user->id)->where('role', 'observer')->select('case_id'));
        }
        $tasks = DB::table('app.patient_tasks')->whereNotIn('status', ['completed', 'cancelled']);
        $followUps = DB::table('app.follow_ups')
            ->join('app.decisions', 'app.decisions.id', '=', 'app.follow_ups.decision_id')
            ->whereIn('app.decisions.case_id', $caseIds)
            ->whereNotIn('app.follow_ups.status', ['completed', 'cancelled']);
        $alerts = DB::table('clinical.kb_change_alerts')->where('status', 'new');

        return [
            'counts' => [
                'patients' => ClinicalPatient::rosterVisible()->count(),
                'open_cases' => ClinicalCase::accessibleTo($user)->whereIn('status', ['draft', 'active', 'in_review'])->count(),
                'upcoming_sessions' => $this->upcomingSessions()->count(),
                'open_decisions' => (clone $openDecisions)->count(),
                'needs_my_vote' => (clone $needsVote)->count(),
                'open_follow_ups' => (clone $followUps)->count(),
                'open_tasks' => (clone $tasks)->count(),
                'new_alerts' => (clone $alerts)->count(),
                'open_odysseys' => DB::table('app.diagnostic_odysseys')->whereNull('deleted_at')
                    ->whereNotIn('status', ['closed', 'diagnosed'])->count(),
                'variants' => DB::table('clinical.genomic_variants')->count(),
                'imaging_studies' => DB::table('clinical.imaging_studies')->count(),
                'open_flags' => DB::table('app.patient_flags')->whereNull('resolved_at')->count(),
            ],
            'sessions' => $this->upcomingSessions()
                ->withCount(['sessionCases', 'participants'])
                ->limit(self::LIST_LIMIT)
                ->get(['id', 'title', 'scheduled_at', 'duration_minutes', 'status', 'session_type']),
            'votes_needed' => $needsVote->with('clinicalCase:id,title')->latest()->limit(self::LIST_LIMIT)
                ->get(['id', 'case_id', 'recommendation', 'decision_type', 'urgency', 'status', 'created_at']),
            'tasks' => $tasks
                ->join('clinical.patients', 'clinical.patients.id', '=', 'app.patient_tasks.patient_id')
                ->orderByRaw('app.patient_tasks.due_date asc nulls last')->orderBy('app.patient_tasks.id')
                ->limit(self::LIST_LIMIT)
                ->get(['app.patient_tasks.id', 'app.patient_tasks.title', 'app.patient_tasks.due_date',
                    'app.patient_tasks.priority', 'app.patient_tasks.status', 'app.patient_tasks.patient_id',
                    'app.patient_tasks.assigned_to', 'clinical.patients.first_name', 'clinical.patients.last_name']),
            'follow_ups' => $followUps
                ->orderByRaw('app.follow_ups.due_date asc nulls last')->orderBy('app.follow_ups.id')
                ->limit(self::LIST_LIMIT)
                ->get(['app.follow_ups.id', 'app.follow_ups.title', 'app.follow_ups.due_date',
                    'app.follow_ups.status', 'app.follow_ups.assigned_to', 'app.decisions.case_id']),
        ];
    }

    /**
     * Every roster patient with record counts per type and events per month.
     *
     * @return list<array<string, mixed>>
     */
    public function patients(User $user): array
    {
        $patients = ClinicalPatient::rosterVisible()
            ->with(['conditions' => fn ($q) => $q
                ->select('id', 'patient_id', 'concept_name', 'status', 'severity', 'onset_date')
                ->orderBy('id')])
            ->orderBy('last_name')->orderBy('first_name')->orderBy('id')
            ->get();
        $ids = $patients->modelKeys();
        [$counts, $months] = $this->activity($ids);

        $cases = ClinicalCase::accessibleTo($user)->whereIn('patient_id', $ids)
            ->orderByDesc('updated_at')
            ->get(['id', 'title', 'status', 'urgency', 'specialty', 'patient_id', 'clinical_question'])
            ->groupBy('patient_id');
        $flags = $this->countByPatient(DB::table('app.patient_flags')->whereNull('resolved_at'), $ids);
        $tasks = $this->countByPatient(
            DB::table('app.patient_tasks')->whereNotIn('status', ['completed', 'cancelled']), $ids);

        return $patients->map(fn (ClinicalPatient $p): array => [
            'id' => $p->id,
            'mrn' => $p->mrn,
            'first_name' => $p->first_name,
            'last_name' => $p->last_name,
            'date_of_birth' => $p->date_of_birth?->toDateString(),
            'deceased_at' => $p->deceased_at?->toDateString(),
            'sex' => $p->sex,
            'category' => $p->category,
            'primary_condition' => $this->primaryCondition($p),
            'case' => $cases->get($p->id)?->first()?->only(['id', 'title', 'status', 'urgency', 'clinical_question']),
            'open_flags' => (int) ($flags[$p->id] ?? 0),
            'open_tasks' => (int) ($tasks[$p->id] ?? 0),
            'counts' => (object) ($counts[$p->id] ?? []),
            'activity' => (object) ($months[$p->id] ?? []),
        ])->values()->all();
    }

    /** The first recorded active problem, which the source systems list as the index diagnosis. */
    private function primaryCondition(ClinicalPatient $patient): ?string
    {
        $active = $patient->conditions->firstWhere('status', 'active') ?? $patient->conditions->first();

        return $active?->concept_name;
    }

    /**
     * @param  list<int>  $ids
     * @return array{array<int, array<string, int>>, array<int, array<string, array<string, int>>>}
     */
    private function activity(array $ids): array
    {
        $counts = [];
        $months = [];
        foreach (self::LANES as $lane => [$table, $column]) {
            $month = $column === null ? 'null' : "to_char({$column}, 'YYYY-MM')";
            $rows = DB::table($table)->whereIn('patient_id', $ids)
                ->selectRaw("patient_id, {$month} as month, count(*) as total")
                ->groupBy('patient_id', 'month')->orderBy('month')->get();
            foreach ($rows as $row) {
                $counts[$row->patient_id][$lane] = ($counts[$row->patient_id][$lane] ?? 0) + (int) $row->total;
                if ($row->month !== null) {
                    $months[$row->patient_id][$lane][$row->month] = (int) $row->total;
                }
            }
        }

        return [$counts, $months];
    }

    /** @param list<int> $ids */
    private function countByPatient(Builder $query, array $ids): Collection
    {
        return $query->whereIn('patient_id', $ids)->groupBy('patient_id')
            ->selectRaw('patient_id, count(*) as total')->pluck('total', 'patient_id');
    }

    private function upcomingSessions(): \Illuminate\Database\Eloquent\Builder
    {
        return Session::query()->whereIn('status', ['scheduled', 'live'])
            ->where('scheduled_at', '>=', now()->subHours(12))->orderBy('scheduled_at');
    }
}
