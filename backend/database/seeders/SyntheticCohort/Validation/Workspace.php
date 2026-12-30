<?php

namespace Database\Seeders\SyntheticCohort\Validation;

use Carbon\CarbonImmutable;
use Database\Seeders\SyntheticCohortSeeder as Cohort;
use Illuminate\Support\Facades\DB;

final class Workspace
{
    private array $reviews;

    private const DOMAINS = [
        'imaging' => ['imaging_studies', 'study_date'], 'genomic' => ['genomic_variants', null],
        'measurement' => ['measurements', 'measured_at'], 'procedure' => ['procedures', 'performed_date'],
        'medication' => ['medications', 'start_date'], 'condition' => ['conditions', 'onset_date'],
    ];

    public function __construct(private readonly Audit $audit)
    {
        $this->reviews = Cohort::data('reviews');
    }

    public function verify(object $p): void
    {
        $a = $this->audit;
        $cases = $a->rows('app.cases', $p->id)->whereNull('deleted_at');
        $a->check($cases->count() === 1, "$p->mrn expected one MDT case");
        $case = $cases->first();
        if (! $case) {
            return;
        }
        $a->when($p, "case #$case->id", $case->created_at, $case->closed_at);
        $a->when($p, 'meeting', $case->scheduled_at, planned: true);
        $a->check(mb_strlen($case->clinical_question ?? '') >= 40 && mb_strlen($case->summary ?? '') >= 80
            && filled($case->title) && $case->scheduled_at > $case->created_at, "$p->mrn incomplete referral");
        if ($p->deceased_at) {
            $a->check($case->status === 'closed' && filled($case->closed_at), "$p->mrn deceased with open case");
        }
        $asOf = CarbonImmutable::parse($p->deceased_at ?? Cohort::ANCHOR);
        $age = (int) CarbonImmutable::parse($p->date_of_birth)->diffInYears($asOf);
        if (preg_match('/\b(?:(?:he|she) is (?:now )?|at age |at (?=\d+ (?:he|she)\b))(\d{1,3})\b|\b(\d{1,3})\s*(?:yo\b|y\/o\b|[- ]year[- ]old\b)/i',
            $case->summary.' '.$case->clinical_question, $match)) {
            $a->check($age === (int) ($match[1] ?: $match[2]), "$p->mrn current age inconsistent with birth date");
        }
        $team = $a->rows('app.case_team_members', $case->id, 'case_id')->whereNotNull('accepted_at')->pluck('user_id');
        $a->check($team->unique()->count() >= 3, "$p->mrn missing care team");
        $comments = $a->rows('app.case_discussions', $case->id, 'case_id')->whereNull('deleted_at')->keyBy('id');
        $a->check($comments->count() >= 3 && $comments->whereNotNull('parent_id')->count() >= 2
            && $comments->whereNotNull('record_ref')->isNotEmpty(), "$p->mrn insufficient threaded discussion or chart reference");
        foreach ($comments as $r) {
            $a->when($p, "comment #$r->id", $r->created_at);
            $parent = $comments->get($r->parent_id);
            $a->check($r->patient_id === $p->id && $team->contains($r->user_id) && filled($r->content)
                && $r->created_at >= $case->created_at && (! $r->parent_id || ($parent && $parent->created_at < $r->created_at)),
                "$p->mrn invalid thread, author or date #$r->id");
            if ($r->domain || $r->record_ref) {
                $this->reference($p, $r);
            }
        }

        $agenda = $a->rows('app.session_cases', $case->id, 'case_id')->first();
        $meeting = $agenda ? $a->all('app.clinical_sessions')->firstWhere('id', $agenda->session_id) : null;
        $a->check($meeting && ! $meeting->deleted_at && $meeting->scheduled_at === $case->scheduled_at
            && $a->rows('app.session_participants', $meeting->id, 'session_id')->count() >= 3,
            "$p->mrn missing team meeting or inconsistent schedule");

        $decisions = $a->rows('app.decisions', $p->id)->where('case_id', $case->id);
        $a->check($decisions->isNotEmpty(), "$p->mrn missing decision");
        foreach ($decisions as $d) {
            $a->when($p, "decision #$d->id", $d->created_at, $d->finalized_at);
            $votes = $a->rows('app.decision_votes', $d->id, 'decision_id');
            $a->check($votes->isNotEmpty() && $team->contains($d->proposed_by) && $d->created_at >= $case->created_at
                && filled($d->recommendation) && filled($d->rationale)
                && ($d->status === 'approved' ? $team->contains($d->finalized_by) && $d->finalized_at && $d->session_id === $meeting?->id
                    : ! $d->finalized_at), "$p->mrn invalid decision or missing votes #$d->id");
            foreach ($votes as $v) {
                $a->when($p, "vote #$v->id", $v->created_at);
                $a->check($team->contains($v->user_id) && in_array($v->vote, ['agree', 'disagree', 'abstain'], true)
                    && $v->created_at >= $d->created_at && (! $d->finalized_at || $v->created_at <= $d->finalized_at)
                    && ($v->vote === 'agree' || filled($v->comment)), "$p->mrn invalid vote #$v->id");
            }
            $follow = $a->rows('app.follow_ups', $d->id, 'decision_id');
            $a->check($follow->isNotEmpty(), "$p->mrn missing follow-up #$d->id");
            foreach ($follow as $f) {
                $a->check($f->patient_id === $p->id && $f->created_at >= $d->created_at && $team->contains($f->assigned_to),
                    "$p->mrn invalid follow-up #$f->id");
                $this->assignment($p, $f);
            }
        }
        $flags = $a->rows('app.patient_flags', $p->id);
        $tasks = $a->rows('app.patient_tasks', $p->id);
        $a->check($flags->isNotEmpty() && $tasks->isNotEmpty(), "$p->mrn missing flag or task");
        foreach ($flags as $r) {
            $a->when($p, "flag #$r->id", $r->created_at, $r->resolved_at);
            $a->check(filled($r->title) && (! $p->deceased_at || $r->resolved_at), "$p->mrn unaddressed flag #$r->id");
            $this->reference($p, $r);
        }
        foreach ($tasks as $r) {
            $this->assignment($p, $r);
            if ($r->record_ref) {
                $this->reference($p, $r);
            }
        }
        $post = $a->all('app.commons_messages')->whereNull('deleted_at')->firstWhere('body', $this->reviews[$p->mrn]['post'] ?? '');
        $reply = $post ? $a->rows('app.commons_messages', $post->id, 'parent_id')->whereNull('deleted_at')
            ->firstWhere('body', $this->reviews[$p->mrn]['reply'] ?? '') : null;
        $a->check($post && $reply && $post->channel_id === $reply->channel_id && $team->contains($post->user_id)
            && $team->contains($reply->user_id) && $post->created_at < $reply->created_at, "$p->mrn missing Commons exchange");
        if ($post && $reply) {
            $a->when($p, 'Commons', $post->created_at, $reply->created_at);
        }
    }

    private function assignment(object $p, object $r): void
    {
        $a = $this->audit;
        $a->when($p, "assignment #$r->id", $r->created_at, $r->completed_at);
        $a->when($p, "due date #$r->id", $r->due_date, planned: true);
        $a->check(filled($r->title) && $r->assigned_to && $r->due_date >= substr($r->created_at, 0, 10)
            && ($r->status === 'completed') === (bool) $r->completed_at && (! $p->deceased_at || $r->completed_at),
            "$p->mrn invalid task or follow-up #$r->id");
    }

    private function reference(object $p, object $r): void
    {
        $a = $this->audit;
        [$table, $date] = self::DOMAINS[$r->domain] ?? [null, null];
        $parts = explode(':', (string) $r->record_ref);
        $target = $table && count($parts) === 2 ? $a->rows('clinical.'.$table, $p->id)->firstWhere('id', (int) $parts[1]) : null;
        $a->check($target && $r->record_ref === "$r->domain:$target->id" && (! $date || $target->{$date} <= $r->created_at),
            "$p->mrn invalid or premature chart reference #$r->id");
    }

    public function summary(): array
    {
        $a = $this->audit;
        $staff = DB::table('app.users as u')->join('app.model_has_roles as m', 'u.id', '=', 'm.model_id')
            ->join('app.roles as r', 'm.role_id', '=', 'r.id')->where('u.email', 'like', 'rounds.%@aurora.example')
            ->select('u.email', 'u.name', 'r.name as role')->get()->keyBy('email');
        foreach (Cohort::data('clinicians') as $alias => [$name, , , $role]) {
            $person = $staff->get("rounds.$alias@aurora.example");
            $a->check($person && $person->name === $name && $person->role === $role, "Missing fictional clinician or role for $alias");
        }
        $sessions = $a->all('app.clinical_sessions')->whereNull('deleted_at');
        $past = $sessions->filter(fn ($s) => $s->status === 'completed' && $s->ended_at && $s->started_at < $s->ended_at
            && $s->ended_at < Cohort::ANCHOR)->count();
        $today = $sessions->filter(fn ($s) => str_starts_with($s->scheduled_at, Cohort::ANCHOR))->count();
        $future = $sessions->filter(fn ($s) => $s->status === 'scheduled' && substr($s->scheduled_at, 0, 10) > Cohort::ANCHOR)->count();
        $a->check($past > 0 && $today > 0 && $future > 0, 'Sessions must span past, anchor day and upcoming dates');
        $a->check(! array_diff(['agree', 'disagree', 'abstain'], $a->all('app.decision_votes')->pluck('vote')->all()), 'Missing vote types');

        return ['clinicians' => $staff->count(), 'past' => $past, 'today' => $today, 'upcoming' => $future];
    }
}
