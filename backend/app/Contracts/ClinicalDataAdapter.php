<?php

namespace App\Contracts;

interface ClinicalDataAdapter
{
    /** Everything a profile can contain besides the patient, in response order. */
    public const PROFILE_SECTIONS = [
        'conditions', 'medications', 'procedures', 'measurements', 'observations', 'visits', 'notes',
        'imaging', 'genomics', 'condition_eras', 'drug_eras', 'observation_periods',
    ];

    public function getPatient(string $patientId): ?array;

    public function getConditions(string $patientId): array;

    public function getMedications(string $patientId): array;

    public function getProcedures(string $patientId): array;

    public function getMeasurements(string $patientId): array;

    public function getObservations(string $patientId): array;

    public function getVisits(string $patientId): array;

    public function getNotes(string $patientId, int $page = 1, int $perPage = 50): array;

    public function getImaging(string $patientId): array;

    public function getGenomics(string $patientId): array;

    /**
     * The patient with their complete history, or with only the given sections.
     * Sections that were not requested are absent, never empty.
     *
     * @param  list<value-of<self::PROFILE_SECTIONS>>|null  $sections  Null returns every section.
     * @param  bool  $recordsOnly  Leaves out the standards projection that an adapter adds to each record.
     * @return array<string, mixed> Empty when the patient does not exist.
     */
    public function getFullProfile(string $patientId, ?array $sections = null, bool $recordsOnly = false): array;

    public function searchPatients(string $query, int $limit = 20): array;
}
