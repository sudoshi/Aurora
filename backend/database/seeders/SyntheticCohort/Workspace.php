<?php

namespace Database\Seeders\SyntheticCohort;

use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\CardiacDemoSeeder;
use Database\Seeders\SyntheticCohortSeeder as Cohort;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use RuntimeException;

/** All timestamps use the fixed demonstration calendar, including the meeting agenda. */
final class Workspace
{
    private array $users = [];

    public function staff(array $staff): void
    {
        foreach (['admin' => 'admin@acumenus.net', 'reviewer' => 'reviewer@aurora.example'] as $key => $email) {
            $this->users[$key] = DB::table('app.users')->where('email', $email)->firstOrFail()->id;
        }
        foreach ($staff as $key => [$name, $job, $department, $role]) {
            $email = "rounds.$key@aurora.example";
            $user = DB::table('app.users')->where('email', $email)->first();
            if ($user && $user->created_at !== '2026-01-02 08:00:00') {
                throw new RuntimeException("The reserved $key clinician address is already assigned.");
            }
            $id = $user->id ?? null;
            if ($id === null) {
                $id = DB::table('app.users')->insertGetId([
                    'name' => $name, 'email' => $email,
                    'password' => Hash::make(Str::random(64)),
                    'must_change_password' => true, 'is_active' => true,
                    'organization' => 'Aster Vale Teaching Pavilion', 'job_title' => $job,
                    'department' => $department, 'bio' => 'Fictional review team member for synthetic cases.',
                    'created_at' => '2026-01-02 08:00:00', 'updated_at' => '2026-01-02 08:00:00',
                ]);
                User::findOrFail($id)->assignRole($role);
            }
            $this->users[$key] = $id;
        }
    }

    private function insert(string $table, array $row, CarbonImmutable $at): int
    {
        return DB::table('app.'.$table)->insertGetId($row + ['created_at' => $at, 'updated_at' => $at]);
    }

    public function geneticist(): int
    {
        return $this->users['genes'];
    }

    public function review(int $patient, string $mrn, array $r, ?int $original): int
    {
        $primary = $this->users[$r['lead']];
        $second = $this->users[$r['consult']];
        $nurse = $this->users['nurse'];
        $meeting = CarbonImmutable::parse($r['meeting'], 'UTC');
        $closed = $r['closed_at'] ?? null;
        $opened = $closed ? $meeting->subDays(7)
            : CarbonImmutable::parse('2026-12-16 08:00:00', 'UTC')->addMinutes($r['sequence'] * 6);
        $prior = $meeting->toDateString() < Cohort::ANCHOR;
        // The review and its replies are atomic. This marker also survives edits and soft deletes.
        $cases = DB::table('app.cases')->where('patient_id', $patient);
        $installed = (clone $cases)->whereIn('id', DB::table('app.case_discussions')
            ->select('case_id')->where('user_id', $primary)->where('created_at', $opened->addMinutes(12)))->value('id');
        if ($installed) {
            $reference = $this->annotation($patient, $installed, $mrn, $r, $opened);
            if (str_starts_with($mrn, 'CX-') && $reference['record_ref']) {
                // Complete the chart link only on the intact first preview flag.
                DB::table('app.patient_flags')->where([
                    'patient_id' => $patient, 'flagged_by' => $second,
                    'domain' => 'general', 'record_ref' => 'case:'.$installed,
                    'title' => $r['flag'], 'description' => $r['opinion'],
                    'severity' => $r['urgency'] === 'urgent' ? 'attention' : 'informational',
                    'created_at' => $opened->addHours(4), 'updated_at' => $opened->addHours(4),
                    'resolved_at' => null, 'resolved_by' => null,
                ])->update($reference);
            }
            $this->additionalVote($installed, $r, $opened);

            return $installed;
        }
        // Only adopt a case matched by the original payload and provenance.
        // An edited referral or another case for this patient belongs to its author.
        $caseId = $original ?? $this->insert('cases', [
            'patient_id' => $patient, 'created_by' => $primary,
            'title' => $r['title'], 'specialty' => $r['specialty'],
            'case_type' => match ($r['specialty']) {
                'complex_medical' => 'medical_complex', 'rare_disease' => 'rare_disease',
                'surgical' => 'surgical_review', 'oncology' => 'tumor_board',
            },
            'clinical_question' => $r['question'], 'summary' => $r['summary'],
            'urgency' => $r['urgency'], 'scheduled_at' => $meeting,
            'status' => $closed ? 'closed' : ($prior ? 'active' : 'in_review'), 'closed_at' => $closed,
        ], $opened);

        $team = [$primary => 'presenter', $second => 'reviewer', $nurse => 'coordinator',
            $this->users['admin'] => 'coordinator', $this->users['reviewer'] => 'reviewer'];
        foreach ($team as $member => $role) {
            $keys = ['case_id' => $caseId, 'user_id' => $member];
            if (! DB::table('app.case_team_members')->where($keys)->exists()) {
                $this->insert('case_team_members', $keys + ['role' => $role,
                    'invited_at' => $opened, 'accepted_at' => $opened->addMinutes(5)], $opened);
            }
        }
        $context = ['case_id' => $caseId, 'patient_id' => $patient];
        $thread = $this->insert('case_discussions', $context + [
            'user_id' => $primary, 'content' => $r['question'],
        ], $opened->addMinutes(12));
        $this->insert('case_discussions', $context + [
            'user_id' => $second, 'parent_id' => $thread, 'content' => $r['opinion'],
        ], $opened->addHours(2));

        $reference = $this->annotation($patient, $caseId, $mrn, $r, $opened);
        $session = $this->session($mrn, $r, $caseId, $meeting, $prior, $primary, $second);
        $at = $prior ? $meeting->addMinutes(8 + 15 * ($r['order'] - 1)) : $opened->addDays(6);
        $status = $r['decision'];
        $final = in_array($status, ['approved', 'deferred', 'rejected'], true);
        $decision = $this->insert('decisions', $context + [
            'session_id' => $prior ? $session : null, 'proposed_by' => $primary,
            'decision_type' => $r['kind'], 'recommendation' => $r['plan'],
            'rationale' => $r['opinion'], 'urgency' => $r['urgency'], 'status' => $status,
            'finalized_at' => $final ? $at->addMinutes(4) : null,
            'finalized_by' => $final ? $second : null, 'ai_generated' => false,
        ], $at);
        foreach ([$primary => 'agree', $second => $status === 'deferred' ? 'abstain' : 'agree'] as $voter => $vote) {
            if ($voter === $second && $status === 'proposed') {
                continue;
            }
            $this->insert('decision_votes', ['decision_id' => $decision, 'user_id' => $voter,
                'vote' => $vote, 'comment' => $voter === $second ? $r['opinion'] : null], $at->addMinutes(2));
        }
        $done = $r['done'] ?? false;
        $due = $at->addDays($done ? 1 : ($prior ? 7 : 10));
        $this->insert('follow_ups', [
            'patient_id' => $patient, 'decision_id' => $decision, 'assigned_to' => $nurse,
            'title' => $r['action'], 'description' => $r['plan'], 'due_date' => $due->toDateString(),
            'status' => $done ? 'completed' : ($prior ? 'in_progress' : 'pending'),
            'completed_at' => $done ? $due : null,
        ], $at->addMinutes(5));
        $this->insert('patient_tasks', [
            'patient_id' => $patient, 'created_by' => $primary, 'assigned_to' => $second, 'domain' => 'general',
            'title' => $r['task'], 'description' => $r['question'], 'priority' => $r['urgency'] === 'urgent' ? 'high' : 'normal',
            'due_date' => $meeting->toDateString(), 'status' => $prior ? 'completed' : 'in_progress',
            'completed_by' => $prior ? $second : null, 'completed_at' => $prior ? $meeting->subHour() : null,
        ], $opened->addHours(3));
        $this->insert('patient_flags', $reference + [
            'patient_id' => $patient, 'flagged_by' => $second,
            'title' => $r['flag'], 'description' => $r['opinion'],
            'severity' => $r['urgency'] === 'urgent' ? 'attention' : 'informational',
            'resolved_at' => $closed, 'resolved_by' => $closed ? $primary : null,
        ], $opened->addHours(4));
        $this->messages($r, $primary, $second, $opened->addDays(5));
        $this->additionalVote($caseId, $r, $opened);

        return $caseId;
    }

    private function additionalVote(int $case, array $review, CarbonImmutable $opened): void
    {
        if (! isset($review['additional_vote'])) {
            return;
        }
        [$role, $vote, $reason] = $review['additional_vote'];
        $member = $this->users[$role];
        $when = $opened->addDays(6);
        $decision = DB::table('app.decisions')->where([
            'case_id' => $case, 'proposed_by' => $this->users[$review['lead']], 'created_at' => $when,
            'status' => 'under_review', 'recommendation' => $review['plan'],
        ])->value('id');
        if (! $decision || DB::table('app.decision_votes')->where('decision_id', $decision)->where('user_id', $member)->exists()) {
            return;
        }
        $keys = ['user_id' => $member, 'case_id' => $case];
        if (! DB::table('app.case_team_members')->where($keys)->exists()) {
            $this->insert('case_team_members', $keys + ['role' => 'reviewer',
                'invited_at' => $when, 'accepted_at' => $when->addHour()], $when);
        }
        $this->insert('decision_votes', ['decision_id' => $decision, 'user_id' => $member,
            'vote' => $vote, 'comment' => $reason], $when->addHours(3));
    }

    private function annotation(int $patient, int $case, string $mrn, array $r, CarbonImmutable $opened): array
    {
        [$domain, $field, $value, $text] = $r['annotation'];
        $table = match ($domain) {
            'imaging' => 'imaging_studies', 'genomic' => 'genomic_variants',
            'measurement' => 'measurements', 'procedure' => 'procedures',
            'medication' => 'medications', 'condition' => 'conditions',
        };
        $target = $field === 'source_id' ? Cohort::SOURCE.":$mrn:$table:$value" : $value;
        $id = DB::table("clinical.$table")->where('patient_id', $patient)->where($field, $target)
            ->orderBy('id')->value('id');
        $reference = ['domain' => $id ? $domain : 'general', 'record_ref' => $id ? "$domain:$id" : null];
        $thread = DB::table('app.case_discussions')->where('case_id', $case)
            ->where('user_id', $this->users[$r['lead']])->where('created_at', $opened->addMinutes(12))
            ->whereNull('deleted_at')->value('id');
        $context = ['case_id' => $case, 'patient_id' => $patient];
        $at = $opened->addDays(3)->addMinutes(40);
        if ($thread && ! DB::table('app.case_discussions')->where($context)->where('created_at', $at)->exists()) {
            $this->insert('case_discussions', $context + $reference + [
                'user_id' => $this->users['nurse'], 'parent_id' => $thread, 'content' => $text,
            ], $at);
        }

        return $reference;
    }

    private function session(string $mrn, array $r, int $caseId, CarbonImmutable $meeting, bool $prior, int $primary, int $second): int
    {
        // CardiacDemoSeeder already attaches a Heart Team agenda to the case.
        $existing = $mrn === CardiacDemoSeeder::MRN ? DB::table('app.clinical_sessions as s')
            ->join('app.session_cases as a', 's.id', '=', 'a.session_id')
            ->where('a.case_id', $caseId)->where('s.created_by', $this->users['admin'])
            ->whereNull('s.deleted_at')->orderBy('s.id')->value('s.id') : null;
        $keys = ['scheduled_at' => $meeting, 'title' => $r['board'], 'created_by' => $this->users['nurse']];
        $id = $existing ?? DB::table('app.clinical_sessions')->where($keys)->value('id')
            ?? $this->insert('clinical_sessions', $keys + [
                'description' => $r['agenda'], 'duration_minutes' => 60,
                'status' => $prior ? 'completed' : 'scheduled',
                'session_type' => match ($r['specialty']) {
                    'oncology' => 'tumor_board', 'surgical' => 'surgical_planning', default => 'mdc',
                },
                'started_at' => $prior ? $meeting : null, 'ended_at' => $prior ? $meeting->addHour() : null,
            ], isset($r['closed_at']) ? $meeting->subDays(8) : CarbonImmutable::parse('2026-12-15 09:00:00', 'UTC'));
        if (! $existing) {
            $this->insert('session_cases', ['session_id' => $id, 'case_id' => $caseId, 'order' => $r['order'],
                'presenter_id' => $primary, 'time_allotted_minutes' => 15, 'status' => $prior ? 'discussed' : 'pending',
            ], $meeting->subDays(2));
        }
        foreach ([$primary => 'presenter', $second => 'reviewer', $this->users['nurse'] => 'moderator',
            $this->users['admin'] => 'moderator', $this->users['reviewer'] => 'reviewer'] as $member => $role) {
            $keys = ['session_id' => $id, 'user_id' => $member];
            if (! DB::table('app.session_participants')->where($keys)->exists()) {
                $this->insert('session_participants', $keys + ['role' => $role,
                    'joined_at' => $prior ? $meeting : null, 'left_at' => $prior ? $meeting->addHour() : null,
                ], $meeting->subDays(2));
            }
        }

        return $id;
    }

    private function messages(array $r, int $lead, int $consult, CarbonImmutable $when): void
    {
        $slug = match ($r['specialty']) {
            'oncology' => 'tumor-board', 'surgical' => 'surgical-planning',
            'rare_disease' => 'rare-diseases', default => 'case-review',
        };
        $channel = DB::table('app.commons_channels')->where('slug', $slug)->firstOrFail()->id;
        foreach ([$lead, $consult, $this->users['reviewer']] as $member) {
            $keys = ['channel_id' => $channel, 'user_id' => $member];
            if (! DB::table('app.commons_channel_members')->where($keys)->exists()) {
                DB::table('app.commons_channel_members')->insert($keys + ['role' => 'member', 'joined_at' => '2026-01-02 09:00:00']);
            }
        }
        $thread = $this->insert('commons_messages', [
            'channel_id' => $channel, 'user_id' => $lead, 'body' => $r['post'],
        ], $when);
        $this->insert('commons_messages', [
            'channel_id' => $channel, 'user_id' => $consult, 'body' => $r['reply'], 'depth' => 1, 'parent_id' => $thread,
        ], $when->addMinutes(17));
    }
}
