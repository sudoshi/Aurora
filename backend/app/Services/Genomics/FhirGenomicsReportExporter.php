<?php

namespace App\Services\Genomics;

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\GenomicVariant;
use App\Services\Fhir\FhirValue;
use Illuminate\Support\Str;

class FhirGenomicsReportExporter
{
    public const GENOMIC_REPORT_PROFILE = 'http://hl7.org/fhir/uv/genomics-reporting/StructureDefinition/genomic-report';

    public const VARIANT_PROFILE = 'http://hl7.org/fhir/uv/genomics-reporting/StructureDefinition/variant';

    /**
     * A code system keeps one identity wherever Aurora runs, so this never follows
     * APP_URL. Defined in tests/fhir/definitions; update both together.
     */
    public const COMPONENT_CODE_SYSTEM = 'https://aurora.acumenus.net/fhir/CodeSystem/aurora-genomics-components';

    private const GENETICS_CATEGORY = [
        'system' => 'http://terminology.hl7.org/CodeSystem/v2-0074',
        'code' => 'GE',
        'display' => 'Genetics',
    ];

    /** The genomics-reporting variant profile requires this category beside GE. */
    private const LABORATORY_CATEGORY = [
        'system' => 'http://terminology.hl7.org/CodeSystem/observation-category',
        'code' => 'laboratory',
        'display' => 'Laboratory',
    ];

    private const GENOMIC_REPORT_LOINC = [
        'system' => 'http://loinc.org',
        'code' => '51969-4',
        'display' => 'Genetic analysis report',
    ];

    private const VARIANT_ASSESSMENT_LOINC = [
        'system' => 'http://loinc.org',
        'code' => '69548-6',
        'display' => 'Genetic variant assessment',
    ];

    /**
     * @return array<string, mixed>
     */
    public function exportForPatient(ClinicalPatient $patient): array
    {
        $patient->loadMissing('identifiers');

        $variants = GenomicVariant::query()
            ->where('patient_id', $patient->id)
            ->orderBy('gene')
            ->orderBy('id')
            ->get();

        $timestamp = now()->toIso8601String();
        $reportId = "aurora-genomics-report-{$patient->id}";
        $variantReferences = $variants
            ->map(fn (GenomicVariant $variant): array => [
                'reference' => "Observation/aurora-genomic-variant-{$variant->id}",
                'display' => $this->variantDisplay($variant),
            ])
            ->values()
            ->all();

        $entries = [
            $this->entry('Patient', (string) $patient->id, $this->patientResource($patient)),
            $this->entry('DiagnosticReport', $reportId, $this->diagnosticReportResource(
                $patient,
                $reportId,
                $variantReferences,
                $variants->count(),
                $timestamp,
            )),
        ];

        foreach ($variants as $variant) {
            $entries[] = $this->entry(
                'Observation',
                "aurora-genomic-variant-{$variant->id}",
                $this->variantObservationResource($patient, $variant),
            );
        }

        return [
            'resourceType' => 'Bundle',
            'id' => "aurora-fhir-genomics-report-{$patient->id}",
            'type' => 'collection',
            'timestamp' => $timestamp,
            'entry' => $entries,
        ];
    }

    public function variantCountForPatient(ClinicalPatient $patient): int
    {
        return GenomicVariant::where('patient_id', $patient->id)->count();
    }

    /**
     * @return array<string, mixed>
     */
    private function patientResource(ClinicalPatient $patient): array
    {
        $identifiers = [];

        if ($patient->mrn) {
            $identifiers[] = [
                'system' => 'urn:aurora:mrn',
                'value' => $patient->mrn,
            ];
        }

        foreach ($patient->identifiers as $identifier) {
            $identifiers[] = FhirValue::withoutEmpty([
                'system' => FhirValue::systemUri($identifier->source_system ?: $identifier->identifier_type),
                'type' => ['text' => $identifier->identifier_type],
                'value' => $identifier->identifier_value,
            ]);
        }

        return FhirValue::withoutEmpty([
            'resourceType' => 'Patient',
            'id' => (string) $patient->id,
            'identifier' => $identifiers,
            'name' => [[
                'family' => $patient->last_name,
                'given' => array_values(array_filter([$patient->first_name])),
            ]],
            'gender' => $this->fhirGender($patient->sex),
            'birthDate' => FhirValue::date($patient->date_of_birth),
        ]);
    }

    /**
     * @param  array<int, array<string, string>>  $variantReferences
     * @return array<string, mixed>
     */
    private function diagnosticReportResource(
        ClinicalPatient $patient,
        string $reportId,
        array $variantReferences,
        int $variantCount,
        string $timestamp,
    ): array {
        return FhirValue::withoutEmpty([
            'resourceType' => 'DiagnosticReport',
            'id' => $reportId,
            'meta' => [
                'profile' => [self::GENOMIC_REPORT_PROFILE],
            ],
            'status' => 'final',
            'category' => [[
                'coding' => [self::GENETICS_CATEGORY],
                'text' => 'Genetics',
            ]],
            'code' => [
                'coding' => [self::GENOMIC_REPORT_LOINC],
                'text' => 'Aurora genomic variants report',
            ],
            'subject' => $this->patientReference($patient),
            'effectiveDateTime' => $timestamp,
            'issued' => $timestamp,
            'result' => $variantReferences,
            'conclusion' => sprintf(
                'Aurora exported %d locally stored genomic variant%s.',
                $variantCount,
                $variantCount === 1 ? '' : 's',
            ),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function variantObservationResource(ClinicalPatient $patient, GenomicVariant $variant): array
    {
        return FhirValue::withoutEmpty([
            'resourceType' => 'Observation',
            'id' => "aurora-genomic-variant-{$variant->id}",
            'meta' => [
                'profile' => [self::VARIANT_PROFILE],
            ],
            'identifier' => $this->variantIdentifiers($variant),
            'status' => 'final',
            'category' => [
                ['coding' => [self::LABORATORY_CATEGORY]],
                ['coding' => [self::GENETICS_CATEGORY], 'text' => 'Genetics'],
            ],
            'code' => [
                'coding' => [self::VARIANT_ASSESSMENT_LOINC],
                'text' => 'Genomic variant',
            ],
            'subject' => $this->patientReference($patient),
            'effectiveDateTime' => FhirValue::dateTime($variant->created_at),
            'valueString' => $this->variantDisplay($variant),
            'component' => array_values(array_filter([
                $this->component('gene', 'Gene', $variant->gene),
                $this->component('variant', 'Variant', $variant->variant),
                $this->component('variant_type', 'Variant type', $variant->variant_type),
                $this->component('chromosome', 'Chromosome', $variant->chromosome),
                $this->component('position', 'Position', $variant->position, numeric: true),
                $this->component('reference_allele', 'Reference allele', $variant->ref_allele),
                $this->component('alternate_allele', 'Alternate allele', $variant->alt_allele),
                $this->component('zygosity', 'Zygosity', $variant->zygosity),
                $this->component('allele_frequency', 'Allele frequency', $variant->allele_frequency, numeric: true),
                $this->component('clinical_significance', 'Clinical significance', $variant->clinical_significance),
                $this->component('actionability', 'Actionability', $variant->actionability),
                ...$this->profileComponents($variant),
            ])),
        ]);
    }

    /**
     * @return array<int, array<string, string>>
     */
    private function variantIdentifiers(GenomicVariant $variant): array
    {
        $identifiers = [[
            'system' => 'urn:aurora:genomic-variant',
            'value' => (string) $variant->id,
        ]];

        if ($variant->source_id) {
            $identifiers[] = FhirValue::withoutEmpty([
                'system' => 'urn:aurora:source'.($variant->source_type ? ':'.Str::slug($variant->source_type) : ''),
                'value' => $variant->source_id,
            ]);
        }

        return $identifiers;
    }

    /**
     * Standard genomics-reporting components, emitted beside Aurora's own so a
     * receiver can read coordinates together with the assembly they refer to.
     *
     * @return array<int, array<string, mixed>|null>
     */
    private function profileComponents(GenomicVariant $variant): array
    {
        $build = GenomeBuild::normalize($variant->genome_build);
        $assembly = match ($build) {
            'GRCh37' => 'LA14029-5',
            'GRCh38' => 'LA26806-2',
            default => null,
        };
        $allelicState = match (strtolower((string) $variant->zygosity)) {
            'heterozygous' => 'LA6706-1',
            'homozygous' => 'LA6705-3',
            default => null,
        };
        $hasPosition = $variant->position !== null;

        return [
            $this->loincComponent('48018-6', 'Gene studied', ['valueCodeableConcept' => ['text' => $variant->gene]]),
            $this->loincComponent('62374-4', 'Reference sequence assembly', $assembly ? $this->loincAnswer($assembly, (string) $build) : []),
            $this->loincComponent('48013-7', 'Genomic reference sequence', ($refSeq = GenomeBuild::refSeq($build, $variant->chromosome)) ? [
                'valueCodeableConcept' => ['coding' => [['system' => 'http://www.ncbi.nlm.nih.gov/refseq', 'code' => $refSeq]]],
            ] : []),
            $this->loincComponent('81254-5', 'Genomic allele start-end', $hasPosition ? ['valueRange' => ['low' => ['value' => (int) $variant->position]]] : []),
            $this->loincComponent('92822-6', 'Genomic coordinate system', $hasPosition ? $this->loincAnswer('LA30102-0', '1-based character counting') : []),
            $this->loincComponent('69547-8', 'Genomic ref allele', ['valueString' => $variant->ref_allele]),
            $this->loincComponent('69551-0', 'Genomic alt allele', ['valueString' => $variant->alt_allele]),
            $this->loincComponent('53034-5', 'Allelic state', $allelicState ? $this->loincAnswer($allelicState, strtolower((string) $variant->zygosity)) : []),
            $this->loincComponent('81258-6', 'Sample variant allelic frequency', $variant->allele_frequency === null ? [] : [
                'valueQuantity' => ['value' => (float) $variant->allele_frequency, 'system' => 'http://unitsofmeasure.org', 'code' => '1'],
            ]),
        ];
    }

    /** @return array<string, mixed> */
    private function loincAnswer(string $code, string $display): array
    {
        return ['valueCodeableConcept' => ['coding' => [['system' => 'http://loinc.org', 'code' => $code, 'display' => $display]]]];
    }

    /**
     * @param  array<string, mixed>  $value
     * @return array<string, mixed>|null null when there is nothing to report
     */
    private function loincComponent(string $code, string $text, array $value): ?array
    {
        $value = FhirValue::withoutEmpty($value);

        return $value === [] ? null : [
            'code' => ['coding' => [['system' => 'http://loinc.org', 'code' => $code]], 'text' => $text],
        ] + $value;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function component(string $code, string $display, mixed $value, bool $numeric = false): ?array
    {
        if ($value === null || $value === '') {
            return null;
        }

        return FhirValue::withoutEmpty([
            'code' => [
                'coding' => [[
                    'system' => self::COMPONENT_CODE_SYSTEM,
                    'code' => $code,
                    'display' => $display,
                ]],
                'text' => $display,
            ],
            'valueString' => $numeric ? null : (string) $value,
            'valueQuantity' => $numeric ? ['value' => (float) $value] : null,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function entry(string $resourceType, string $id, array $resource): array
    {
        return [
            'fullUrl' => $this->resourceUrl($resourceType, $id),
            'resource' => $resource,
        ];
    }

    /**
     * @return array<string, string>
     */
    private function patientReference(ClinicalPatient $patient): array
    {
        return [
            'reference' => "Patient/{$patient->id}",
            'display' => trim("{$patient->first_name} {$patient->last_name}") ?: $patient->mrn,
        ];
    }

    private function variantDisplay(GenomicVariant $variant): string
    {
        return trim(implode(' ', array_filter([
            $variant->gene,
            $variant->variant,
            $variant->clinical_significance ? "({$variant->clinical_significance})" : null,
        ]))) ?: "Variant {$variant->id}";
    }

    private function resourceUrl(string $resourceType, string $id): string
    {
        return sprintf('%s/fhir/%s/%s', $this->baseUrl(), $resourceType, $id);
    }

    private function baseUrl(): string
    {
        return rtrim((string) config('app.url', 'http://localhost'), '/');
    }

    private function fhirGender(?string $sex): ?string
    {
        return match (strtolower((string) $sex)) {
            'male', 'm' => 'male',
            'female', 'f' => 'female',
            'other', 'o' => 'other',
            'unknown', 'unk', 'u' => 'unknown',
            default => null,
        };
    }
}
