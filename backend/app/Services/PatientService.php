<?php

namespace App\Services;

use App\Contracts\ClinicalDataAdapter;
use App\Models\Clinical\ClinicalNote;
use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\Condition;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\ImagingStudy;
use App\Models\Clinical\Measurement;
use App\Models\Clinical\Medication;
use App\Models\Clinical\Observation;
use App\Models\Clinical\Procedure;
use App\Models\Clinical\Visit;
use App\Services\Adapters\FhirAdapter;
use App\Services\Adapters\ManualAdapter;
use App\Services\Adapters\OmopAdapter;
use InvalidArgumentException;

class PatientService
{
    private ClinicalDataAdapter $adapter;

    private PatientEventService $events;

    public function __construct(?ClinicalDataAdapter $adapter = null, ?PatientEventService $events = null)
    {
        $this->events = $events ?? new PatientEventService;
        $this->adapter = $adapter ?? $this->resolveConfiguredAdapter();
    }

    /**
     * Get a patient profile via the adapter: complete, or only the given sections.
     *
     * @param  list<value-of<ClinicalDataAdapter::PROFILE_SECTIONS>>|null  $sections
     */
    public function getProfile(string $patientId, ?array $sections = null, bool $recordsOnly = false): array
    {
        return $this->adapter->getFullProfile($patientId, $sections, $recordsOnly);
    }

    /**
     * Records only, with the newest events of each requested event section instead of all of them.
     * `event_pages` tells per domain how many events exist and how to load the rest.
     *
     * @param  list<value-of<ClinicalDataAdapter::PROFILE_SECTIONS>>|null  $sections
     * @return array<string, mixed>
     */
    public function getProfileWithEventPages(string $patientId, ?array $sections, int $eventLimit): array
    {
        $sections ??= ClinicalDataAdapter::PROFILE_SECTIONS;
        $rest = $this->adapter->getFullProfile($patientId, array_values(array_diff($sections, PatientEventService::SECTIONS)), true);
        $domains = array_flip(PatientEventService::SECTIONS);
        $profile = ['patient' => $rest['patient']];
        $pages = [];

        foreach (array_intersect(ClinicalDataAdapter::PROFILE_SECTIONS, $sections) as $section) {
            if (! isset($domains[$section])) {
                $profile[$section] = $rest[$section];

                continue;
            }
            $page = $this->events->page($patientId, $domains[$section], $eventLimit);
            $profile[$section] = $page['data'];
            $pages[$domains[$section]] = $page['meta'];
        }

        return $profile + ['event_pages' => (object) $pages];
    }

    /**
     * Search patients via the adapter.
     */
    public function searchPatients(string $query, int $limit = 20): array
    {
        return $this->adapter->searchPatients($query, $limit);
    }

    /**
     * Create a new patient via manual entry.
     *
     * @param  array<string, mixed>  $data
     */
    public function createPatient(array $data): ClinicalPatient
    {
        return ClinicalPatient::create($data);
    }

    /**
     * Get aggregate counts per clinical domain for a patient.
     */
    public function getStats(string $patientId): array
    {
        return [
            'conditions' => Condition::where('patient_id', $patientId)->count(),
            'medications' => Medication::where('patient_id', $patientId)->count(),
            'procedures' => Procedure::where('patient_id', $patientId)->count(),
            'measurements' => Measurement::where('patient_id', $patientId)->count(),
            'observations' => Observation::where('patient_id', $patientId)->count(),
            'visits' => Visit::where('patient_id', $patientId)->count(),
            'notes' => ClinicalNote::where('patient_id', $patientId)->count(),
            'imaging_studies' => ImagingStudy::where('patient_id', $patientId)->count(),
            'genomic_variants' => GenomicVariant::where('patient_id', $patientId)->count(),
        ];
    }

    private function resolveConfiguredAdapter(): ClinicalDataAdapter
    {
        $driver = strtolower((string) config('clinical.adapter', 'manual'));

        return match ($driver) {
            'manual' => new ManualAdapter,
            'fhir' => new FhirAdapter,
            'omop' => new OmopAdapter,
            default => throw new InvalidArgumentException("Unsupported clinical data adapter [{$driver}]."),
        };
    }
}
