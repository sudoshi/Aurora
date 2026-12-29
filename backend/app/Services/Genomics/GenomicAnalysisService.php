<?php

namespace App\Services\Genomics;

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\GenomicVariant;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Descriptive research summaries. No model calls, inferred negative tests,
 * diagnosis dates, or synthetic event times. See docs/interop/genomic-analysis.md.
 */
final class GenomicAnalysisService
{
    private const CHART_LIMIT = 20000;

    private const PANEL_LIMIT = 200;

    /**
     * One observed interval per person. Avoid extending last contact to the
     * query date or treating an import timestamp as the start of follow-up.
     */
    private function intervals(): Builder
    {
        $visits = DB::table('clinical.visits')
            ->whereNotNull('admission_date')
            ->whereRaw('admission_date <= CURRENT_TIMESTAMP')
            ->selectRaw('patient_id, min(admission_date)::date as first_day,
                max(case when discharge_date between admission_date and CURRENT_TIMESTAMP
                    then discharge_date else admission_date end)::date as last_day')
            ->groupBy('patient_id');

        return DB::query()->fromSub($visits, 'v')
            ->join('clinical.patients as p', 'p.id', '=', 'v.patient_id')
            ->whereRaw('(p.deceased_at is null or p.deceased_at::date between v.first_day and CURRENT_DATE)')
            ->selectRaw('v.patient_id, coalesce(p.deceased_at::date, v.last_day) - v.first_day as t,
                (p.deceased_at is not null)::int as e');
    }

    public function survival(string $gene, ?string $variant): array
    {
        $cohort = DB::table('clinical.genomic_variants')
            ->select('patient_id')
            ->selectRaw(
                'bool_or(lower(gene) = lower(?)'.($variant === null ? '' : ' and variant = ?').') as matched',
                $variant === null ? [$gene] : [$gene, $variant],
            )->groupBy('patient_id');

        $rows = $this->intervals()
            ->joinSub($cohort, 'c', 'c.patient_id', '=', 'v.patient_id')
            ->addSelect('c.matched')
            ->orderBy('t')->orderByDesc('e')
            ->limit(self::CHART_LIMIT + 1)->get();

        if ($rows->count() > self::CHART_LIMIT) {
            throw ValidationException::withMessages(['gene' => 'This cohort exceeds the interactive chart limit of 20,000 people.']);
        }
        $matched = $other = [];
        foreach ($rows as $row) {
            $point = ['t' => (int) $row->t, 'e' => (int) $row->e];
            if ($row->matched) {
                $matched[] = $point;
            } else {
                $other[] = $point;
            }
        }

        return [
            'gene' => $gene, 'hgvs' => $variant,
            'mutated' => $matched, 'n_mutated' => count($matched),
            // Historical UI field names. A missing record is not a genotype.
            'wildtype' => $other, 'n_wildtype' => count($other),
            'comparator' => 'no_matching_variant_record',
            'origin' => 'first_recorded_visit', 'event' => 'recorded_death', 'censor' => 'last_recorded_visit',
        ];
    }

    private function carriers(array $genes): Builder
    {
        return DB::table('clinical.genomic_variants')->select('patient_id')
            ->selectRaw('upper(gene) as gene')
            ->whereIn(DB::raw('lower(gene)'), array_map('strtolower', $genes))
            ->distinct();
    }

    private function exposures(): Builder
    {
        return DB::table('clinical.medications')
            ->whereNotNull('start_date')->whereRaw('start_date <= CURRENT_DATE')
            ->whereRaw("trim(drug_name) <> ''")
            ->groupBy('patient_id', 'drug_name')
            ->selectRaw('patient_id, drug_name as drug, min(start_date) as first_start');
    }

    public function treatmentMatrix(array $genes): array
    {
        return DB::query()->fromSub($this->carriers($genes), 'c')
            ->joinSub($this->exposures(), 'm', 'c.patient_id', '=', 'm.patient_id')
            ->join('clinical.patients as p', 'p.id', '=', 'm.patient_id')
            ->whereRaw('(p.deceased_at is null or p.deceased_at::date between m.first_start and CURRENT_DATE)')
            ->groupBy('c.gene', 'm.drug')
            ->selectRaw('c.gene, m.drug, count(*) as n, count(p.deceased_at)::float / count(*) as event_rate')
            ->orderBy('c.gene')->orderBy('m.drug')->get()
            ->map(fn ($row) => ['gene' => $row->gene, 'drug' => $row->drug, 'n' => (int) $row->n, 'event_rate' => (float) $row->event_rate])
            ->all();
    }

    public function characterization(): array
    {
        $variants = DB::table('clinical.genomic_variants');
        $totals = (clone $variants)->selectRaw('count(*) as records, count(distinct patient_id) as patients')->first();
        $patients = (int) $totals->patients;
        $genes = (clone $variants)->selectRaw('upper(gene) as symbol, count(distinct patient_id) as n')
            ->whereRaw("trim(gene) <> '' and upper(gene) <> ?", [GenomicVariant::UNKNOWN_GENE])
            ->groupByRaw('upper(gene)')->orderByDesc('n')->orderBy('symbol')->limit(20)->get();
        $types = $variants->selectRaw("coalesce(nullif(trim(variant_type), ''), 'Unspecified') as kind, count(*) as n")
            ->groupBy('kind')->orderBy('kind')->pluck('n', 'kind');

        return [
            'top_genes' => $genes->map(fn ($row) => [
                'gene' => $row->symbol, 'n' => (int) $row->n, 'pct' => round(100 * $row->n / max(1, $patients), 1),
            ])->all(),
            'total_patients' => $patients, 'total_variants' => (int) $totals->records,
            'variant_type_dist' => (object) $types->all(),
            // The assay denominator (callable bases) is not available.
            'tmb_distribution' => [],
        ];
    }

    public function panel(ClinicalPatient $patient): array
    {
        $rows = GenomicVariant::query()->where('patient_id', $patient->id)
            ->orderByDesc('id')->limit(self::PANEL_LIMIT + 1)->get();
        $truncated = $rows->count() > self::PANEL_LIMIT;
        $rows = $rows->take(self::PANEL_LIMIT);
        $genes = $rows->pluck('gene')->map(fn ($gene) => strtoupper(trim((string) $gene)))
            ->reject(fn ($gene) => in_array($gene, ['', GenomicVariant::UNKNOWN_GENE], true))
            ->unique()->values()->all();
        $actionable = $rows->whereInStrict('actionability', ['Tier I', 'Tier II'])->pluck('gene')
            ->map(fn ($gene) => strtoupper(trim((string) $gene)))->intersect($genes)->unique()->values()->all();

        $outcomes = $patterns = [];
        if ($genes !== []) {
            $others = $this->carriers($genes)->where('patient_id', '<>', $patient->id);
            $outcomes = $this->similarOutcomes($others);
            $patterns = $this->drugPatterns($others);
        }
        $summary = sprintf(
            '%d variant records%s. Comparisons include other people with a record in the same gene. Recorded exposures and follow-up are descriptive only.',
            $rows->count(), $truncated ? ' shown (most recent 200 only)' : '',
        );

        return [
            'person_id' => $patient->id,
            'demographics' => $patient->sex ? ['Sex' => $patient->sex] : null,
            'variants' => $rows->map(fn (GenomicVariant $v) => [
                'id' => $v->id, 'gene' => $v->gene, 'variant' => $v->variant, 'variant_type' => $v->variant_type,
                'chromosome' => $v->chromosome, 'position' => $v->position, 'genome_build' => $v->genome_build,
                'allele_frequency' => $v->allele_frequency === null ? null : (float) $v->allele_frequency,
                'zygosity' => $v->zygosity, 'variant_class' => $v->actionability,
                'clinical_significance' => $v->clinical_significance,
                'hgvs_c' => null, 'hgvs_p' => null, 'clinvar_id' => null, 'clinvar_significance' => null,
            ])->values()->all(),
            'truncated' => $truncated,
            'actionable_genes' => $actionable, 'evidence_summary' => $summary,
            'similar_patients' => $outcomes, 'drug_patterns' => $patterns,
        ];
    }

    private function similarOutcomes(Builder $others): array
    {
        // Tied events all share the same risk set. Remove censored individuals
        // only after accounting for all observed events at that time.
        $times = DB::query()->fromSub($this->intervals(), 'v')
            ->joinSub($others, 'c', 'c.patient_id', '=', 'v.patient_id')
            ->selectRaw('c.gene, v.t, count(*) as n, sum(v.e) as events')
            ->groupBy('c.gene', 'v.t')->orderBy('c.gene')->orderBy('v.t')
            ->get()->groupBy('gene');
        $results = [];
        foreach ($times as $gene => $points) {
            $count = $risk = (int) $points->sum('n');
            $survival = 1.0;
            $median = null;
            foreach ($points as $point) {
                $survival *= 1 - $point->events / $risk;
                if ($median === null && $survival <= 0.5 + 1e-12) {
                    $median = (int) $point->t;
                }
                $risk -= $point->n;
            }
            $results[] = [
                'gene' => (string) $gene, 'n_similar' => $count, 'median_survival_days' => $median,
                'event_rate' => $points->sum('events') / $count,
            ];
        }

        return $results;
    }

    private function drugPatterns(Builder $others): array
    {
        $cohort = DB::query()->fromSub($others, 'g')->select('patient_id')->distinct();
        $total = DB::query()->fromSub($cohort, 'c')->count();
        if (! $total) {
            return [];
        }

        return DB::query()->fromSub($cohort, 'c')
            ->joinSub($this->exposures(), 'm', 'm.patient_id', '=', 'c.patient_id')
            ->join('clinical.patients as p', 'p.id', '=', 'c.patient_id')
            ->whereRaw('(p.deceased_at is null or p.deceased_at::date between m.first_start and CURRENT_DATE)')
            ->selectRaw('m.drug, count(*) as n')->groupBy('m.drug')
            ->orderByDesc('n')->orderBy('m.drug')->limit(10)->get()
            ->map(fn ($row) => ['drug' => $row->drug, 'n' => (int) $row->n, 'pct' => round(100 * $row->n / $total, 1)])
            ->all();
    }
}
