<?php

namespace App\Services\Adapters;

use App\Contracts\ClinicalDataAdapter;
use App\Models\Clinical\ClinicalNote;
use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\Condition;
use App\Models\Clinical\ConditionEra;
use App\Models\Clinical\DrugEra;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\ImagingStudy;
use App\Models\Clinical\Measurement;
use App\Models\Clinical\Medication;
use App\Models\Clinical\Observation;
use App\Models\Clinical\Procedure;
use App\Models\Clinical\Visit;

class ManualAdapter implements ClinicalDataAdapter
{
    public function getPatient(string $patientId): ?array
    {
        $patient = ClinicalPatient::with('identifiers')->find($patientId);

        if (! $patient) {
            return null;
        }

        return $patient->toArray();
    }

    public function getConditions(string $patientId): array
    {
        return Condition::where('patient_id', $patientId)
            ->orderByDesc('onset_date')
            ->get()
            ->toArray();
    }

    public function getMedications(string $patientId): array
    {
        return Medication::where('patient_id', $patientId)
            ->orderByDesc('start_date')
            ->get()
            ->toArray();
    }

    public function getProcedures(string $patientId): array
    {
        return Procedure::where('patient_id', $patientId)
            ->orderByDesc('performed_date')
            ->get()
            ->toArray();
    }

    public function getMeasurements(string $patientId): array
    {
        return Measurement::where('patient_id', $patientId)
            ->orderByDesc('measured_at')
            ->get()
            ->toArray();
    }

    public function getObservations(string $patientId): array
    {
        return Observation::where('patient_id', $patientId)
            ->orderByDesc('observed_at')
            ->get()
            ->toArray();
    }

    public function getVisits(string $patientId): array
    {
        return Visit::where('patient_id', $patientId)
            ->with('clinicalNotes')
            ->orderByDesc('admission_date')
            ->get()
            ->toArray();
    }

    public function getNotes(string $patientId, int $page = 1, int $perPage = 50): array
    {
        $paginator = ClinicalNote::where('patient_id', $patientId)
            ->orderByDesc('authored_at')
            ->paginate($perPage, ['*'], 'page', $page);

        return [
            'data' => $paginator->items(),
            'total' => $paginator->total(),
            'page' => $paginator->currentPage(),
            'per_page' => $paginator->perPage(),
            'last_page' => $paginator->lastPage(),
        ];
    }

    public function getImaging(string $patientId): array
    {
        return ImagingStudy::where('patient_id', $patientId)
            ->with(['series', 'imagingMeasurements', 'segmentations'])
            ->orderByDesc('study_date')
            ->get()
            ->toArray();
    }

    public function getGenomics(string $patientId): array
    {
        return GenomicVariant::where('patient_id', $patientId)
            ->orderBy('gene')
            ->get()
            ->toArray();
    }

    /** This adapter adds no projection, so $recordsOnly makes no difference. */
    public function getFullProfile(string $patientId, ?array $sections = null, bool $recordsOnly = false): array
    {
        $patient = $this->getPatient($patientId);

        if (! $patient) {
            return [];
        }

        $profile = ['patient' => $patient];
        foreach (self::PROFILE_SECTIONS as $section) {
            if ($sections === null || in_array($section, $sections, true)) {
                $profile[$section] = $this->profileSection($section, $patientId);
            }
        }

        return $profile;
    }

    private function profileSection(string $section, string $patientId): array
    {
        return match ($section) {
            'conditions' => $this->normalizeEvents($section, $this->getConditions($patientId)),
            'medications' => $this->normalizeEvents($section, $this->getMedications($patientId)),
            'procedures' => $this->normalizeEvents($section, $this->getProcedures($patientId)),
            'measurements' => $this->normalizeEvents($section, $this->getMeasurements($patientId)),
            'observations' => $this->normalizeEvents($section, $this->getObservations($patientId)),
            // Notes have their own section, so the profile does not load them again per visit.
            'visits' => $this->normalizeEvents(
                $section,
                Visit::where('patient_id', $patientId)->orderByDesc('admission_date')->get()->toArray()
            ),
            'notes' => $this->getNotes($patientId),
            'imaging' => $this->getImaging($patientId),
            'genomics' => $this->getGenomics($patientId),
            'condition_eras' => $this->conditionEras($patientId),
            'drug_eras' => $this->drugEras($patientId),
            // The clinical schema has no observation_period table.
            'observation_periods' => [],
        };
    }

    /** @return list<array<string, mixed>> */
    private function conditionEras(string $patientId): array
    {
        return ConditionEra::where('patient_id', $patientId)
            ->orderBy('era_start')
            ->orderBy('id')
            ->get()
            ->map(fn (ConditionEra $era): array => [
                'id' => $era->id,
                'condition_name' => $era->concept_name,
                'condition_code' => null,
                'start_date' => $era->era_start->toDateString(),
                'end_date' => $era->era_end?->toDateString(),
                'occurrence_count' => $era->occurrence_count,
            ])
            ->all();
    }

    /** @return list<array<string, mixed>> */
    private function drugEras(string $patientId): array
    {
        return DrugEra::where('patient_id', $patientId)
            ->orderBy('era_start')
            ->orderBy('id')
            ->get()
            ->map(fn (DrugEra $era): array => [
                'id' => $era->id,
                'drug_name' => $era->drug_name,
                'drug_code' => null,
                'start_date' => $era->era_start->toDateString(),
                'end_date' => $era->era_end?->toDateString(),
                'gap_days' => $era->gap_days,
            ])
            ->all();
    }

    // ── Normalization helpers ────────────────────────────────────────────

    /**
     * Rows of an event section in the shape that the profile returns.
     *
     * @param  array<int, array<string, mixed>>  $rows
     * @return list<array<string, mixed>>
     */
    public function normalizeEvents(string $section, array $rows): array
    {
        return array_values(match ($section) {
            'conditions' => $this->normalizeConditions($rows),
            'medications' => $this->normalizeMedications($rows),
            'procedures' => $this->normalizeProcedures($rows),
            'measurements' => $this->normalizeMeasurements($rows),
            'observations' => $this->normalizeObservations($rows),
            'visits' => $this->normalizeVisits($rows),
        });
    }

    private function normalizeConditions(array $rows): array
    {
        return array_map(fn (array $r) => [
            'id' => $r['id'],
            'domain' => 'condition',
            'concept_name' => $r['concept_name'],
            'concept_code' => $r['concept_code'] ?? null,
            'vocabulary' => $r['vocabulary'] ?? null,
            'start_date' => $r['onset_date'],
            'end_date' => $r['resolution_date'] ?? null,
            'type_name' => $r['status'] ?? null,
            'aurora_domain' => $r['domain'] ?? null,
        ], $rows);
    }

    private function normalizeMedications(array $rows): array
    {
        return array_map(fn (array $r) => [
            'id' => $r['id'],
            'domain' => 'medication',
            'concept_name' => $r['drug_name'],
            'concept_code' => $r['concept_code'] ?? null,
            'vocabulary' => $r['vocabulary'] ?? null,
            'start_date' => $r['start_date'] ?? $r['created_at'],
            'end_date' => $r['end_date'] ?? null,
            'drug_name' => $r['drug_name'],
            'route' => $r['route'] ?? null,
            'dose_value' => isset($r['dose_value']) ? (float) $r['dose_value'] : null,
            'dose_unit' => $r['dose_unit'] ?? null,
            'frequency' => $r['frequency'] ?? null,
            'type_name' => $r['status'] ?? null,
        ], $rows);
    }

    private function normalizeProcedures(array $rows): array
    {
        return array_map(fn (array $r) => [
            'id' => $r['id'],
            'domain' => 'procedure',
            'concept_name' => $r['procedure_name'],
            'concept_code' => $r['concept_code'] ?? null,
            'vocabulary' => $r['vocabulary'] ?? null,
            'start_date' => $r['performed_date'],
            'end_date' => null,
            'type_name' => $r['status'] ?? null,
        ], $rows);
    }

    private function normalizeMeasurements(array $rows): array
    {
        return array_map(fn (array $r) => [
            'id' => $r['id'],
            'domain' => 'measurement',
            'concept_name' => $r['measurement_name'],
            'concept_code' => $r['concept_code'] ?? null,
            'vocabulary' => $r['vocabulary'] ?? null,
            'start_date' => $r['measured_at'],
            'end_date' => null,
            'value_numeric' => isset($r['value_numeric']) ? (float) $r['value_numeric'] : null,
            'value_as_string' => $r['value_text'] ?? null,
            'unit' => $r['unit'] ?? null,
            'reference_range_low' => isset($r['reference_range_low']) ? (float) $r['reference_range_low'] : null,
            'reference_range_high' => isset($r['reference_range_high']) ? (float) $r['reference_range_high'] : null,
            'abnormal_flag' => $r['abnormal_flag'] ?? null,
        ], $rows);
    }

    private function normalizeObservations(array $rows): array
    {
        return array_map(fn (array $r) => [
            'id' => $r['id'],
            'domain' => 'observation',
            'concept_name' => $r['observation_name'],
            'concept_code' => $r['concept_code'] ?? null,
            'vocabulary' => $r['vocabulary'] ?? null,
            'start_date' => $r['observed_at'],
            'end_date' => null,
            'value_as_string' => $r['value_text'] ?? null,
            'value_numeric' => isset($r['value_numeric']) ? (float) $r['value_numeric'] : null,
            'unit' => $r['unit'] ?? null,
        ], $rows);
    }

    private function normalizeVisits(array $rows): array
    {
        return array_map(fn (array $r) => [
            'id' => $r['id'],
            'domain' => 'visit',
            'concept_name' => $r['visit_type'] ?? 'Visit',
            'concept_code' => null,
            'start_date' => $r['admission_date'],
            'end_date' => $r['discharge_date'] ?? null,
            'type_name' => $r['visit_type'] ?? null,
            'visit_id' => $r['id'],
        ], $rows);
    }

    public function searchPatients(string $query, int $limit = 20): array
    {
        $searchTerm = "%{$query}%";

        return ClinicalPatient::where(function ($q) use ($searchTerm) {
            $q->where('first_name', 'ilike', $searchTerm)
                ->orWhere('last_name', 'ilike', $searchTerm)
                ->orWhere('mrn', 'ilike', $searchTerm)
                ->orWhereHas('conditions', function ($sub) use ($searchTerm) {
                    $sub->where('concept_name', 'ilike', $searchTerm);
                });
        })
            // Conditions feed the patient's category; without them it runs a query per patient.
            ->with('conditions:id,patient_id,concept_name')
            ->limit($limit)
            ->get()
            ->makeHidden('conditions')
            ->toArray();
    }
}
