<?php

namespace App\Services\Adapters;

use App\Contracts\ClinicalDataAdapter;
use Illuminate\Contracts\Support\Arrayable;

abstract class LocalStandardsAdapter implements ClinicalDataAdapter
{
    public function __construct(
        protected ?ManualAdapter $manualAdapter = null,
    ) {
        $this->manualAdapter ??= new ManualAdapter;
    }

    public function getPatient(string $patientId): ?array
    {
        $patient = $this->manualAdapter->getPatient($patientId);

        return $patient ? $this->decoratePatient($patient) : null;
    }

    public function getConditions(string $patientId): array
    {
        return $this->decorateCollection('conditions', $this->manualAdapter->getConditions($patientId), $patientId);
    }

    public function getMedications(string $patientId): array
    {
        return $this->decorateCollection('medications', $this->manualAdapter->getMedications($patientId), $patientId);
    }

    public function getProcedures(string $patientId): array
    {
        return $this->decorateCollection('procedures', $this->manualAdapter->getProcedures($patientId), $patientId);
    }

    public function getMeasurements(string $patientId): array
    {
        return $this->decorateCollection('measurements', $this->manualAdapter->getMeasurements($patientId), $patientId);
    }

    public function getObservations(string $patientId): array
    {
        return $this->decorateCollection('observations', $this->manualAdapter->getObservations($patientId), $patientId);
    }

    public function getVisits(string $patientId): array
    {
        return $this->decorateCollection('visits', $this->manualAdapter->getVisits($patientId), $patientId);
    }

    public function getNotes(string $patientId, int $page = 1, int $perPage = 50): array
    {
        return $this->decorateNotes($this->manualAdapter->getNotes($patientId, $page, $perPage), $patientId);
    }

    public function getImaging(string $patientId): array
    {
        return $this->decorateCollection('imaging', $this->manualAdapter->getImaging($patientId), $patientId);
    }

    public function getGenomics(string $patientId): array
    {
        return $this->decorateCollection('genomics', $this->manualAdapter->getGenomics($patientId), $patientId);
    }

    public function getFullProfile(string $patientId, ?array $sections = null, bool $recordsOnly = false): array
    {
        $profile = $this->manualAdapter->getFullProfile($patientId, $sections, $recordsOnly);

        if ($profile === [] || $recordsOnly) {
            return $profile;
        }

        $profile['patient'] = $this->decoratePatient($profile['patient']);

        foreach ([
            'conditions',
            'medications',
            'procedures',
            'measurements',
            'observations',
            'visits',
            'imaging',
            'genomics',
        ] as $domain) {
            if (isset($profile[$domain])) {
                $profile[$domain] = $this->decorateCollection($domain, $profile[$domain], $patientId);
            }
        }

        if (isset($profile['notes'])) {
            $profile['notes'] = $this->decorateNotes($profile['notes'], $patientId);
        }

        return $profile;
    }

    public function searchPatients(string $query, int $limit = 20): array
    {
        return $this->decorateCollection('patient', $this->manualAdapter->searchPatients($query, $limit));
    }

    /**
     * Full-profile rows are normalized without a patient_id, so the owning
     * patient is supplied here; without it a projection has no subject.
     *
     * @param  array<int, mixed>  $records
     * @return array<int, array<string, mixed>>
     */
    protected function decorateCollection(string $domain, array $records, ?string $patientId = null): array
    {
        $context = $patientId === null ? [] : ['patient_id' => (int) $patientId];

        return array_map(
            fn (mixed $record): array => $this->decorateRecord($domain, $this->recordToArray($record) + $context),
            $records
        );
    }

    /**
     * @param  array<string, mixed>  $notes
     * @return array<string, mixed>
     */
    protected function decorateNotes(array $notes, ?string $patientId = null): array
    {
        if (! array_key_exists('data', $notes) || ! is_array($notes['data'])) {
            return $notes;
        }

        $notes['data'] = $this->decorateCollection('notes', $notes['data'], $patientId);

        return $notes;
    }

    /**
     * @param  array<string, mixed>  $record
     * @return array<string, mixed>
     */
    protected function decoratePatient(array $record): array
    {
        return $this->decorateRecord('patient', $record);
    }

    /**
     * @param  array<string, mixed>  $record
     * @return array<string, mixed>
     */
    abstract protected function decorateRecord(string $domain, array $record): array;

    /**
     * @return array<string, mixed>
     */
    private function recordToArray(mixed $record): array
    {
        if (is_array($record)) {
            return $record;
        }

        if ($record instanceof Arrayable) {
            return $record->toArray();
        }

        return (array) $record;
    }
}
