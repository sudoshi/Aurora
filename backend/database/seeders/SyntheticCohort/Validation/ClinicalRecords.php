<?php

namespace Database\Seeders\SyntheticCohort\Validation;

use Database\Seeders\SyntheticCohortSeeder as Cohort;
use DateTimeImmutable;
use Illuminate\Support\Collection;

final class ClinicalRecords
{
    private array $bounds;

    private array $noteBodies = [];

    private const VITALS = ['8480-6', '8462-4', '8867-4', '8310-5', '59408-5', '9279-1', '29463-7'];

    public function __construct(private readonly Audit $audit)
    {
        $this->bounds = Cohort::data('measurement-bounds');
    }

    public function verify(object $p): void
    {
        $a = $this->audit;
        $ids = $a->rows('clinical.patient_identifiers', $p->id);
        $a->check(filled($p->first_name) && filled($p->last_name) && filled($p->date_of_birth)
            && filled($p->race) && filled($p->ethnicity) && in_array($p->sex, ['Male', 'Female', 'M', 'F'], true)
            && $ids->count() >= 2 && $ids->contains('identifier_value', $p->mrn)
            && $ids->every(fn ($r) => filled($r->identifier_type) && filled($r->identifier_value) && filled($r->source_system)),
            "$p->mrn incomplete demographics or identifiers");
        $a->when($p, 'birth', $p->date_of_birth);
        if ($p->deceased_at) {
            $a->check($p->deceased_at <= Cohort::ANCHOR.' 23:59:59', "$p->mrn death after anchor");
        }

        $observations = $a->rows('clinical.observations', $p->id);
        foreach (['allergies', 'family_history', 'social_history', 'functional_status'] as $category) {
            $a->check($observations->contains(fn ($r) => $r->category === $category && filled($r->value_text)), "$p->mrn missing $category");
        }
        foreach ($observations as $r) {
            $a->coded($p, 'observation', $r, ['LOINC', 'SNOMED']);
            $a->when($p, "observation #$r->id", $r->observed_at);
            $a->check(filled($r->observation_name) && (filled($r->value_text) || is_numeric($r->value_numeric)), "$p->mrn empty observation #$r->id");
        }
        $procedures = $a->rows('clinical.procedures', $p->id);
        $a->check($procedures->isNotEmpty(), "$p->mrn missing procedures");
        foreach ($procedures as $r) {
            $a->coded($p, 'procedure', $r, ['CPT4', 'SNOMED']);
            $a->when($p, "procedure #$r->id", $r->performed_date);
            $a->check(filled($r->procedure_name) && filled($r->performer), "$p->mrn missing procedure details #$r->id");
        }
        foreach ($a->rows('clinical.outcome_trajectories', $p->id) as $r) {
            $a->when($p, "trajectory #$r->id", $r->assessed_at, $r->computed_at);
        }
        $this->problems($p);
        $this->prescriptions($p, $observations);
        $this->encounters($p, $observations);
        $this->measurements($p);
    }

    private function problems(object $p): void
    {
        $a = $this->audit;
        $conditions = $a->rows('clinical.conditions', $p->id);
        $eras = $a->rows('clinical.condition_eras', $p->id);
        $a->check($conditions->isNotEmpty() && $eras->isNotEmpty(), "$p->mrn missing problems or eras");
        foreach ($eras as $era) {
            $a->when($p, "condition era #$era->id", $era->era_start, $era->era_end);
            $a->check($era->occurrence_count > 0 && (! $p->deceased_at || $era->era_end !== null), "$p->mrn incomplete condition era #$era->id");
        }
        foreach ($conditions as $r) {
            $a->coded($p, 'condition', $r, ['ICD10CM', 'SNOMED']);
            $a->when($p, "condition #$r->id", $r->onset_date, $r->resolution_date);
            $a->check(filled($r->concept_name) && $r->status === ($r->resolution_date === null ? 'active' : 'resolved'),
                "$p->mrn condition #$r->id resolution date and status disagree");
            $end = $r->resolution_date ?? ($p->deceased_at ? substr($p->deceased_at, 0, 10) : null);
            $a->check($eras->contains(fn ($e) => $e->concept_name === $r->concept_name && $e->era_start === $r->onset_date && $e->era_end === $end),
                "$p->mrn condition #$r->id missing matching era");

            // This fixture has no discordant anatomy histories. Check both the code and displayed label.
            $male = str_starts_with($p->sex, 'M');
            $words = $r->concept_name.' '.($a->vocabulary[$r->vocabulary][$r->concept_code][1] ?? '');
            $conflict = $male
                ? preg_match('/\b(?:pregnan\w*|placent\w*|ovari\w*|ovary|uterine|uterus|endometr\w*|vaginal|vulva\w*|female breast|cervix)\b/i', $words)
                : preg_match('/\b(?:prostat\w*|testicular|testis|testes|scrot\w*|penile|penis|male breast|epididym\w*)\b/i', $words);
            if ($r->vocabulary === 'ICD10CM') {
                $conflict = $conflict || preg_match($male
                    ? '/^(?:O|C5[1-8]|N[78]|N9[0-8]|Z3[234]|C50\.[0-9]1)/'
                    : '/^(?:C6[0-3]|N4|N5[0-3]|C50\.[0-9]2)/', $r->concept_code);
            }
            $a->check(! $conflict, "$p->mrn sex-inconsistent condition #$r->id");
        }
    }

    private function prescriptions(object $p, Collection $observations): void
    {
        $a = $this->audit;
        $meds = $a->rows('clinical.medications', $p->id);
        $eras = $a->rows('clinical.drug_eras', $p->id);
        $a->check($meds->isNotEmpty() && $eras->isNotEmpty(), "$p->mrn missing medication or drug era");
        foreach ($eras as $era) {
            $a->when($p, "drug era #$era->id", $era->era_start, $era->era_end);
            $a->check($era->gap_days >= 0 && (! $p->deceased_at || $era->era_end !== null), "$p->mrn incomplete drug era #$era->id");
        }
        $reasons = $observations->where('concept_code', '10160-0');
        foreach ($meds as $r) {
            $a->coded($p, 'medication', $r, ['RxNorm', 'SNOMED']);
            $a->when($p, "medication #$r->id", $r->start_date, $r->end_date);
            $a->check(filled($r->drug_name) && $r->dose_value > 0 && filled($r->dose_unit) && filled($r->route)
                && filled($r->frequency) && filled($r->prescriber) && $r->status === ($r->end_date ? 'completed' : 'active')
                && (! $p->deceased_at || $r->end_date !== null), "$p->mrn medication #$r->id missing dose, route, frequency or stop");
            $a->check($reasons->contains(fn ($o) => $o->observation_name === 'Medication indication · '.$r->drug_name
                && substr($o->observed_at, 0, 10) === $r->start_date && filled($o->value_text)), "$p->mrn missing medication indication #$r->id");
            // Intermittent infusions can share a single exposure era.
            $a->check($eras->contains(fn ($e) => $e->drug_name === $r->drug_name && $e->era_start <= $r->start_date
                && ($r->end_date === null ? $e->era_end === null : $e->era_end >= $r->end_date)), "$p->mrn medication #$r->id outside drug era");
        }
    }

    private function encounters(object $p, Collection $observations): void
    {
        $a = $this->audit;
        $visits = $a->rows('clinical.visits', $p->id)->keyBy('id');
        $a->check($visits->count() >= 8 && $visits->pluck('visit_type')->unique()->count() >= 2, "$p->mrn needs 8 visits of mixed types");
        $reasons = $observations->where('concept_code', '29299-5');
        $notes = $a->rows('clinical.clinical_notes', $p->id);
        $measurements = $a->rows('clinical.measurements', $p->id);
        $procedures = $a->rows('clinical.procedures', $p->id);
        foreach ($visits as $v) {
            $a->when($p, "visit #$v->id", $v->admission_date, $v->discharge_date);
            $a->check(filled($v->attending_provider) && filled($v->facility) && filled($v->department) && filled($v->discharge_date)
                && in_array($v->visit_type, ['inpatient', 'outpatient', 'urgent_care', 'emergency', 'outpatient_procedure'], true)
                && $reasons->contains(fn ($o) => $o->observed_at >= $v->admission_date && $o->observed_at <= $v->discharge_date && filled($o->value_text)),
                "$p->mrn visit #$v->id lacks class, provider or reason in its time window");
            // Procedure records have calendar dates. Lab collection and note signing have times.
            $a->check($notes->contains('visit_id', $v->id)
                || $measurements->contains(fn ($m) => $m->measured_at >= $v->admission_date && $m->measured_at <= $v->discharge_date)
                || $procedures->contains(fn ($r) => $r->performed_date >= substr($v->admission_date, 0, 10)
                    && $r->performed_date <= substr($v->discharge_date, 0, 10)),
                "$p->mrn visit #$v->id has no note, measurement or procedure");
        }
        $detailed = 0;
        foreach ($notes as $r) {
            $a->when($p, "note #$r->id", $r->authored_at);
            $v = $visits->get($r->visit_id);
            $a->check($v && $r->authored_at >= $v->admission_date && $r->authored_at <= $v->discharge_date,
                "$p->mrn note #$r->id has no matching visit");
            $body = trim((string) $r->content);
            $hash = hash('sha256', mb_strtolower(preg_replace('/\s+/u', ' ', $body)));
            $a->check(! isset($this->noteBodies[$hash]), "$p->mrn duplicate note body #$r->id");
            $this->noteBodies[$hash] = true;
            $a->check(mb_strlen($body) >= 220 && str_contains($body, "\n\n") && filled($r->title) && filled($r->author)
                && filled($r->note_type), "$p->mrn incomplete or unsectioned note #$r->id");
            if (mb_strlen($body) >= 350) {
                $detailed++;
            }
        }
        $a->check($detailed >= 8 && $notes->pluck('note_type')->unique()->count() >= 4, "$p->mrn needs 8 detailed notes of mixed types");
        if ($p->deceased_at) {
            $last = substr($p->deceased_at, 0, 10);
            $a->check($visits->contains(fn ($v) => str_starts_with($v->discharge_date, $last))
                && $notes->contains(fn ($n) => $n->note_type === 'death_note' && str_starts_with($n->authored_at, $last)),
                "$p->mrn missing terminal encounter or note");
        }
    }

    private function measurements(object $p): void
    {
        $a = $this->audit;
        $measurements = $a->rows('clinical.measurements', $p->id);
        $dates = $byTime = [];
        $numeric = 0;
        foreach ($measurements as $r) {
            $a->coded($p, 'measurement', $r, ['LOINC', 'SNOMED']);
            $a->when($p, "measurement #$r->id", $r->measured_at);
            $code = $r->concept_code;
            $a->check(filled($r->measurement_name), "$p->mrn missing analyte #$r->id");
            // A broad SNOMED antibody panel concept can carry several named qualitative results.
            $analyte = $r->value_numeric === null ? $code.'|'.$r->measurement_name : $code;
            $a->check(! isset($byTime[$r->measured_at][$analyte]), "$p->mrn duplicate analyte and time #$r->id");
            $byTime[$r->measured_at][$analyte] = $r;
            if ($r->value_numeric === null) {
                $positive = preg_match('/\bpositive\b|^1:|^detected\b|^p\.[A-Z][a-z]{2}\d+|\/HPF/i', (string) $r->value_text);
                $a->check(filled($r->value_text) && $r->abnormal_flag === ($positive ? 'A' : 'N'), "$p->mrn inconsistent qualitative result #$r->id");

                continue;
            }
            $numeric++;
            $dates[$code][substr($r->measured_at, 0, 10)] = true;
            $value = (float) $r->value_numeric;
            $bounds = $this->bounds[$code][$r->unit] ?? null;
            $a->check($bounds && is_numeric($r->value_numeric) && is_finite($value) && $value >= $bounds[0] && $value <= $bounds[1],
                "$p->mrn measurement #$r->id outside physiologic bounds or unknown unit");
            $lo = $r->reference_range_low;
            $hi = $r->reference_range_high;
            $expected = $value < $lo ? 'L' : ($value > $hi ? 'H' : 'N');
            $a->check(is_numeric($lo) && is_numeric($hi) && $lo <= $hi && $r->abnormal_flag === $expected,
                "$p->mrn measurement #$r->id abnormal flag or reference range");
        }
        foreach ($byTime as $time => $set) {
            if (isset($set['8480-6'], $set['8462-4'])) {
                $a->check($set['8480-6']->value_numeric > $set['8462-4']->value_numeric, "$p->mrn inconsistent blood pressure at $time");
            }
            if (isset($set['6690-2'])) {
                $differential = ($set['751-8']->value_numeric ?? 0) + ($set['731-0']->value_numeric ?? 0);
                $a->check($differential <= $set['6690-2']->value_numeric, "$p->mrn white cell differential exceeds total at $time");
            }
            if (isset($set['98979-8']) || isset($set['50384-7'])) {
                $this->filtration($p, $time, $set);
            }
        }
        $trends = array_keys(array_filter($dates, fn ($days) => count($days) >= 5));
        $a->check($numeric >= 40 && count(array_intersect(self::VITALS, $trends)) >= 3 && count(array_diff($trends, self::VITALS)) >= 3,
            "$p->mrn needs 40 quantitative measurements and repeated labs and vitals on 5 dates");
    }

    /** Recompute only the equations identified by these two LOINC codes, with same-draw creatinine in mg/dL. */
    private function filtration(object $p, string $time, array $set): void
    {
        $age = (new DateTimeImmutable($p->date_of_birth))->diff(new DateTimeImmutable($time))->y;
        $cr = (float) ($set['2160-0']->value_numeric ?? 0);
        $height = (float) ($set['8302-2']->value_numeric ?? 0);
        $valid = $cr > 0 && ($set['2160-0']->unit ?? null) === 'mg/dL';
        $expected = null;
        if ($valid && $age >= 18 && ! isset($set['50384-7'])) {
            // CKD-EPI 2021 creatinine equation.
            $female = str_starts_with($p->sex, 'F');
            $ratio = $cr / ($female ? 0.7 : 0.9);
            $expected = 142 * min(1, $ratio) ** ($female ? -0.241 : -0.302) * max(1, $ratio) ** -1.2
                * 0.9938 ** $age * ($female ? 1.012 : 1);
        } elseif ($valid && $age >= 1 && $age < 18 && ! isset($set['98979-8']) && $height > 0 && $set['8302-2']->unit === 'cm') {
            // 2009 bedside Schwartz equation.
            $expected = 0.413 * $height / $cr;
        }
        $reported = $set['98979-8'] ?? $set['50384-7'];
        $this->audit->check($expected !== null && round($expected) === (float) $reported->value_numeric,
            "$p->mrn eGFR disagrees with the inputs or equation at $time");
    }
}
