<?php

namespace Database\Seeders\SyntheticCohort\Validation;

use App\Services\Imaging\ImagingResponseAssessmentService;
use Illuminate\Support\Collection;

final class Studies
{
    // DICOM PS3.16 CID 29 acquisition modalities used by this fixture.
    private const MODALITIES = ['CT', 'DX', 'EMG', 'MR', 'NM', 'OP', 'PT', 'RF', 'US', 'XA'];

    // Local body part keys used by the workspace filters.
    private const BODY_PARTS = [
        'abdomen', 'abdomen_pelvis', 'abdominal_wall', 'ankle', 'brain', 'breast', 'chest', 'chest_abdomen_pelvis',
        'coronary_arteries', 'eyes', 'head', 'heart', 'heart_and_iliofemoral_arteries', 'kidney', 'kidneys', 'knees',
        'lower_extremities', 'lower_extremity', 'lumbar_spine', 'neck', 'pelvis', 'petroclival_dura', 'pharynx',
        'renal_allograft', 'retina', 'right_lower_quadrant', 'right_upper_quadrant', 'sinuses', 'spine', 'teeth',
        'thoracic_spine', 'upper_extremity', 'whole_body', 'wrists',
    ];

    private const TYPES = [
        'longest_diameter', 'short_axis', 'perpendicular_diameter', 'length', 'diameter', 'area', 'lesion_count',
        'suvmax', 'pressure', 'mean_gradient', 'valve_area', 'ejection_fraction', 'relaxation_time',
        'ratio', 'uptake_ratio', 'volume_fraction',
    ];

    private array $uids = [];

    private array $responses = [];

    public function __construct(private readonly Audit $audit) {}

    private function uid(?string $uid): bool
    {
        if (! $uid || strlen($uid) > 64 || ! preg_match('/^[0-9]+(?:\.[0-9]+)+$/D', $uid) || isset($this->uids[$uid])) {
            return false;
        }
        $this->uids[$uid] = true;

        return true;
    }

    public function verify(object $p): void
    {
        $a = $this->audit;
        $studies = $a->rows('clinical.imaging_studies', $p->id)->sortBy('study_date');
        $reports = $a->rows('clinical.clinical_notes', $p->id)
            ->filter(fn ($n) => str_ends_with($n->note_type, '_report') && str_contains($n->content, "\nImpression\n"))
            ->groupBy(fn ($n) => substr($n->authored_at, 0, 10));
        $a->check($studies->isNotEmpty(), "$p->mrn no imaging");
        foreach ($studies->countBy('study_date') as $day => $needed) {
            $a->check(($reports[$day] ?? collect())->count() >= $needed, "$p->mrn missing imaging report with impression on $day");
        }

        $tracked = [];
        $sums = [];
        foreach ($studies as $s) {
            $sameDay = $reports[$s->study_date] ?? collect();
            $a->when($p, "study #$s->id", $s->study_date);
            $a->check($this->uid($s->study_uid) && in_array($s->modality, self::MODALITIES, true)
                && in_array($s->body_part, self::BODY_PARTS, true)
                && filled($s->description) && filled($s->accession_number) && $s->dicom_endpoint === null,
                "$p->mrn invalid study UID, modality, body part or metadata #$s->id");
            $series = $a->rows('clinical.imaging_series', $s->id, 'imaging_study_id')->keyBy('id');
            $a->check($series->isNotEmpty() && $series->count() === $s->num_series
                && $series->sum('num_instances') === $s->num_instances
                && $series->pluck('series_number')->unique()->count() === $series->count(),
                "$p->mrn series inventory mismatch #$s->id");
            foreach ($series as $item) {
                $a->check($this->uid($item->series_uid) && $item->modality === $s->modality
                    && $item->num_instances > 0 && filled($item->description), "$p->mrn invalid imaging series #$item->id");
            }
            $values = [];
            $measurements = $a->rows('clinical.imaging_measurements', $s->id, 'imaging_study_id');
            $available = $measurements->max('measured_at');
            $signed = $sameDay->filter(fn ($note) => $note->authored_at >= $available);
            $a->check($signed->isNotEmpty(), "$p->mrn report missing or signed before measurements for study #$s->id");
            foreach ($measurements as $r) {
                $a->when($p, "imaging measurement #$r->id", $r->measured_at);
                $a->check($series->has($r->imaging_series_id) && substr($r->measured_at, 0, 10) === $s->study_date
                    && in_array($r->measurement_type, self::TYPES, true) && filled($r->measurement_name) && filled($r->body_site)
                    && is_numeric($r->value_numeric) && $r->value_numeric >= 0 && filled($r->unit),
                    "$p->mrn invalid imaging measurement #$r->id");
                if (! $r->target_lesion) {
                    $a->check($r->target_lesion_number === null, "$p->mrn non-target with target number #$r->id");

                    continue;
                }
                $number = $r->target_lesion_number;
                $signature = [$r->body_site, $r->laterality, $r->measurement_type];
                $a->check($number > 0 && ! isset($values[$number]) && $r->unit === 'mm'
                    && in_array($r->measurement_type, ['longest_diameter', 'short_axis'], true)
                    && (isset($tracked[$number]) ? $tracked[$number] === $signature
                        : $r->value_numeric >= ($r->measurement_type === 'short_axis' ? 15 : 10)),
                    "$p->mrn target identity, baseline size or unit mismatch #$r->id");
                $tracked[$number] = $signature;
                $values[$number] = (float) $r->value_numeric;
            }
            foreach ($a->rows('clinical.imaging_segmentations', $s->id, 'imaging_study_id') as $segment) {
                $measurement = $measurements->firstWhere('measurement_name', $segment->label);
                $volume = (float) $segment->volume_mm3;
                $a->check($this->uid($segment->segmentation_uid) && $segment->algorithm === 'synthetic'
                    && $measurement && is_numeric($segment->volume_mm3) && $volume >= 0
                    && ($volume === 0.0) === ((float) $measurement->value_numeric === 0.0)
                    && ($measurement->measurement_type !== 'longest_diameter'
                        || $volume <= pi() * $measurement->value_numeric ** 3 / 6),
                    "$p->mrn segmentation label, volume or UID mismatch #$segment->id");
            }
            if ($values) {
                $a->check(count($values) <= 5 && $this->reported($signed, $values),
                    "$p->mrn target measurements disagree with report #$s->id");
                $sums[$s->id] = array_sum($values);
            }
        }
        if (str_starts_with($p->mrn, 'GC-') || str_starts_with($p->mrn, 'DEMO-ON-')) {
            $this->responses($p, $sums);
        }
    }

    private function reported(Collection $reports, array $values): bool
    {
        $sum = array_sum($values);

        return $reports->contains(function ($report) use ($values, $sum) {
            if (! $sum) {
                return preg_match('/complete|zero|no residual|absence|disappear|no longer visible/i', $report->content);
            }
            $numbers = array_map('floatval', preg_split('/[^0-9.]+/', $report->content, -1, PREG_SPLIT_NO_EMPTY));

            return in_array($sum, $numbers, true) || ! array_diff($values, $numbers);
        });
    }

    private function responses(object $p, array $sums): void
    {
        $found = 0;
        $nadir = null;
        $results = app(ImagingResponseAssessmentService::class)->computeRecistAssessments($p->id)['data'];
        foreach ($results as $r) {
            $category = $r['response_category'];
            if ($category === 'NE') {
                continue;
            }
            $found++;
            $this->responses[$category] = ($this->responses[$category] ?? 0) + 1;
            $baseline = $sums[$r['baseline_study_id']] ?? -1;
            $current = $sums[$r['current_study_id']] ?? -1;
            $nadir ??= $baseline;
            $expected = match (true) {
                $current === 0.0 => 'CR',
                $nadir === 0.0 || ($current - $nadir >= 5 && $current * 5 >= $nadir * 6) => 'PD',
                $current * 10 <= $baseline * 7 => 'PR',
                default => 'SD',
            };
            $this->audit->check($current >= 0 && $baseline > 0 && $category === $expected
                && (float) $r['current_value'] === $current && (float) $r['baseline_value'] === $baseline
                && (float) $r['nadir_value'] === $nadir, "$p->mrn paired response disagrees on ".$r['assessment_date']);
            $nadir = min($nadir, $current);
        }
        $this->audit->check(count($sums) >= 2 && $found >= 1, "$p->mrn no evaluable serial RECIST pair");
    }

    public function summary(): array
    {
        $this->audit->check(isset($this->responses['PR'], $this->responses['PD']), 'Cohort requires both partial response and progression');

        return $this->responses;
    }
}
