<?php

namespace Database\Seeders\SyntheticCohort\Validation;

use Database\Seeders\SyntheticCohortSeeder as Cohort;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/** One consistent, read-only snapshot of the small synthetic installation. */
final class Audit
{
    private array $tables = [];

    private array $indices = [];

    private array $issues = [];

    public readonly array $vocabulary;

    public function __construct()
    {
        $this->vocabulary = Cohort::data('terminology');
    }

    public function all(string $table): Collection
    {
        return $this->tables[$table] ??= DB::table($table)->orderBy('id')->get();
    }

    public function rows(string $table, int $id, string $key = 'patient_id'): Collection
    {
        $groups = $this->indices[$table][$key] ??= $this->all($table)->groupBy($key);

        return $groups->get($id) ?? collect();
    }

    public function check(bool $valid, string $issue): void
    {
        if (! $valid) {
            $this->issues[] = $issue;
        }
    }

    public function finish(): void
    {
        if ($this->issues) {
            throw new RuntimeException('Synthetic cohort failed '.count($this->issues)." checks.\n".implode("\n", array_unique($this->issues)));
        }
    }

    /** Timestamps for reported events, distinct from import metadata and scheduled future appointments. */
    public function when(object $person, string $label, ?string $at, ?string $end = null, bool $planned = false): void
    {
        $latest = $person->deceased_at ?? ($planned ? '9999-12-31 23:59:59' : Cohort::ANCHOR.' 23:59:59');
        $this->check(filled($at) && $person->date_of_birth <= $at && $at <= $latest,
            "$person->mrn $label missing or outside life and observation window");
        if ($end !== null) {
            $this->check($at <= $end && $end <= $latest, "$person->mrn $label ends before start or outside life and observation window");
        }
    }

    public function coded(object $person, string $table, object $row, array $allowed): void
    {
        $code = (string) $row->concept_code;
        $vocab = $row->vocabulary;
        $pattern = match ($vocab) {
            'SNOMED' => '/^[1-9][0-9]{5,17}$/D',
            'ICD10CM' => '/^[A-Z][0-9][A-Z0-9](?:\.[A-Z0-9]{1,4})?$/D',
            'RxNorm' => '/^[1-9][0-9]{0,9}$/D',
            'LOINC' => '/^[1-9][0-9]{0,6}-[0-9]$/D',
            'CPT4' => '/^[0-9]{4}[0-9A-Z]$/D',
            default => null,
        };
        $this->check(in_array($vocab, $allowed, true) && $pattern && preg_match($pattern, $code)
            && isset($this->vocabulary[$vocab][$code]), "$person->mrn $table #$row->id unknown vocabulary, code or format");
    }
}
