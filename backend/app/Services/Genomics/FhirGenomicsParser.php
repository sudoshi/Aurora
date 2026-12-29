<?php

namespace App\Services\Genomics;

use RuntimeException;

/**
 * Reads variant Observations (HL7 Genomics Reporting, FHIR R4 JSON) as simple
 * genomic variants. Anything that cannot be represented exactly is rejected with
 * a reason; nothing is inferred. Reasons never quote the file's contents.
 */
class FhirGenomicsParser
{
    /** Decoded JSON needs many times its size in memory. */
    private const MAX_JSON_BYTES = 10 * 1024 * 1024;

    private const LOINC = 'http://loinc.org';

    private const AURORA_MRN = 'urn:aurora:mrn';

    private const VARIANT = '69548-6';

    private const PRESENT = 'LA9633-4';

    private const ZYGOSITY = ['LA6706-1' => 'heterozygous', 'LA6705-3' => 'homozygous', 'LA6707-9' => 'hemizygous'];

    private const ASSEMBLY = ['LA14029-5' => 'GRCh37', 'LA26806-2' => 'GRCh38'];

    /** Offset from each LOINC coordinate system to 1-based positions. */
    private const COORDINATE_OFFSET = ['LA30102-0' => 0, 'LA30100-4' => 1, 'LA30101-2' => 1];

    /**
     * @return array{variants: list<array<string, mixed>>, errors: list<string>}
     */
    public function parse(string $path, bool $gzip): array
    {
        $resources = $this->resources($this->decode($path, $gzip));
        $observations = array_filter($resources, fn (array $r): bool => $this->isVariant($r));

        if ($observations === []) {
            throw new RuntimeException('The FHIR file contains no variant Observations (LOINC 69548-6).');
        }

        $significance = $this->significanceByVariant($resources);
        $variants = [];
        $errors = [];
        $number = 0;

        foreach ($observations as $key => $observation) {
            $number++;
            try {
                $variants[] = $this->variant($observation, $resources)
                    + ['clinical_significance' => $significance[$key] ?? $this->auroraText($observation, 'clinical_significance')];
            } catch (UnsupportedFhirVariantException $e) {
                $errors[] = "Variant Observation {$number}: {$e->getMessage()}";
            }
        }

        // Two unidentified patients must not both become the sample typed at upload.
        $subjects = array_unique(array_map(fn (array $v): string => $v['subject'], $variants));
        $variants = array_map(function (array $variant) use ($subjects): array {
            $shared = count($subjects) === 1;
            unset($variant['subject']);

            return $variant + ['use_upload_sample' => $shared];
        }, $variants);

        return ['variants' => $variants, 'errors' => $errors];
    }

    /** @return array<string, mixed> */
    private function decode(string $path, bool $gzip): array
    {
        $handle = $gzip ? @gzopen($path, 'rb') : @fopen($path, 'rb');
        if ($handle === false) {
            throw new RuntimeException('Unable to open the FHIR genomic upload.');
        }

        try {
            // Bounded read: a small compressed file can expand without limit.
            $json = (string) stream_get_contents($handle, self::MAX_JSON_BYTES + 1);
        } finally {
            fclose($handle);
        }

        if (strlen($json) > self::MAX_JSON_BYTES) {
            throw new RuntimeException('The FHIR file is larger than the supported 10 MB of JSON.');
        }

        $root = json_decode($json, true, 128);
        if (! is_array($root)) {
            throw new RuntimeException('FHIR Genomics uploads must be valid FHIR R4 JSON. XML and NDJSON are not supported.');
        }

        $type = $root['resourceType'] ?? null;
        if (! is_string($type)) {
            throw new RuntimeException('The JSON file is not a FHIR resource: resourceType is missing.');
        }
        if (! in_array($type, ['Bundle', 'DiagnosticReport', 'Observation'], true)) {
            throw new RuntimeException('Upload a Bundle, DiagnosticReport or Observation; other FHIR resource types are not supported.');
        }

        return $root;
    }

    /**
     * Every resource keyed by its fullUrl, or by Type/id. Contained resources are
     * keyed under their parent, since their ids are only unique inside it.
     *
     * @param  array<string, mixed>  $root
     * @return array<string, array<string, mixed>>
     */
    private function resources(array $root): array
    {
        $entries = $root['resourceType'] === 'Bundle'
            ? (is_array($root['entry'] ?? null) ? $root['entry'] : [])
            : [['resource' => $root]];
        $resources = [];

        foreach (array_values($entries) as $index => $entry) {
            $resource = is_array($entry) ? ($entry['resource'] ?? null) : null;
            if (! is_array($resource) || ! is_string($resource['resourceType'] ?? null)) {
                continue;
            }

            $id = $resource['id'] ?? null;
            $key = is_string($entry['fullUrl'] ?? null) ? $entry['fullUrl']
                : (is_string($id) ? "{$resource['resourceType']}/{$id}" : "entry:{$index}");
            if (isset($resources[$key])) {
                throw new RuntimeException('The FHIR file contains two resources with the same identity.');
            }

            $resources[$key] = ['_key' => $key, '_parent' => $key] + $resource;
            foreach ($this->items($resource, 'contained') as $contained) {
                if (is_string($contained['id'] ?? null) && is_string($contained['resourceType'] ?? null)) {
                    $resources["{$key}#{$contained['id']}"] = ['_key' => "{$key}#{$contained['id']}", '_parent' => $key] + $contained;
                }
            }
        }

        return $resources;
    }

    /**
     * @param  array<string, mixed>  $from
     * @param  array<string, array<string, mixed>>  $resources
     * @return array<string, mixed>|null
     */
    private function resolve(array $from, mixed $reference, array $resources): ?array
    {
        if (! is_string($reference) || $reference === '') {
            return null;
        }
        if (str_starts_with($reference, '#')) {
            return $resources[$from['_parent'].$reference] ?? null;
        }
        if (isset($resources[$reference])) {
            return $resources[$reference];
        }

        // A relative reference resolves against the base of the referring entry's fullUrl.
        $suffix = "/{$from['resourceType']}/".($from['id'] ?? '');

        return str_ends_with($from['_key'], $suffix)
            ? $resources[substr($from['_key'], 0, -strlen($suffix)).'/'.$reference] ?? null
            : null;
    }

    /**
     * @param  array<string, mixed>  $observation
     * @param  array<string, array<string, mixed>>  $resources
     * @return array<string, mixed>
     */
    private function variant(array $observation, array $resources): array
    {
        if (! $this->isFinal($observation)) {
            throw new UnsupportedFhirVariantException('it is not a final result.');
        }
        if (! $this->isPresent($observation)) {
            throw new UnsupportedFhirVariantException('the variant is not reported as present (LOINC LA9633-4).');
        }

        [$chromosome, $build] = $this->location($observation);
        $reference = $this->component($observation, '69547-8')['valueString'] ?? null;
        $alternate = $this->component($observation, '69551-0')['valueString'] ?? null;
        foreach ([$reference, $alternate] as $allele) {
            if (! is_string($allele) || ! preg_match('/^[ACGTN]+$/i', $allele)) {
                throw new UnsupportedFhirVariantException('reference and alternate alleles must both be given as bases; structural and HGVS-only variants are not supported.');
            }
        }

        $protein = $this->conceptText($this->component($observation, '48005-3'));
        $coding = $this->conceptText($this->component($observation, '48004-6'));
        $gene = $this->conceptText($this->component($observation, '48018-6'), preferDisplay: true);

        return [
            'subject' => $this->subjectKey($observation, $resources),
            'sample_id' => $this->sampleId($observation, $resources),
            'chromosome' => $chromosome,
            'position' => $this->position($observation),
            'genome_build' => $build,
            'reference_allele' => $reference,
            'alternate_allele' => $alternate,
            'gene_symbol' => $gene !== null && preg_match('/^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/', $gene) ? $gene : null,
            'variant' => $this->auroraText($observation, 'variant') ?? $protein ?? $coding,
            'variant_type' => $this->auroraText($observation, 'variant_type')
                ?? (strlen($reference) === 1 && strlen($alternate) === 1 ? 'SNV' : 'indel'),
            'zygosity' => self::ZYGOSITY[$this->loincAnswer($this->component($observation, '53034-5'))] ?? null,
            'allele_frequency' => $this->frequency($observation),
            'hgvs_c' => $coding,
            'hgvs_p' => $protein,
            'raw_payload' => ['resource_type' => 'Observation', 'component' => $this->items($observation, 'component')],
        ];
    }

    /**
     * @param  array<string, mixed>  $observation
     * @return array{0: string, 1: string|null}
     */
    private function location(array $observation): array
    {
        $chromosomes = [];
        $builds = [];

        if ($refSeq = $this->component($observation, '48013-7')) {
            $sequence = GenomeBuild::fromRefSeq((string) $this->conceptText($refSeq));
            if ($sequence === null) {
                throw new UnsupportedFhirVariantException('its genomic reference sequence is not a GRCh37 or GRCh38 chromosome.');
            }
            $chromosomes[] = $sequence['chromosome'];
            $builds[] = $sequence['build'];
        }

        if ($identifier = $this->component($observation, '48000-4')) {
            $chromosomes[] = $this->chromosomeFromIdentifier($identifier);
        }
        if ($aurora = $this->auroraText($observation, 'chromosome')) {
            $chromosomes[] = $aurora;
        }

        if ($assembly = $this->component($observation, '62374-4')) {
            $builds[] = self::ASSEMBLY[$this->loincAnswer($assembly)]
                ?? GenomeBuild::normalize($this->conceptText($assembly))
                ?? throw new UnsupportedFhirVariantException('its reference assembly is not GRCh37 or GRCh38.');
        }

        $chromosomes = array_values(array_unique($chromosomes));
        $builds = array_values(array_unique(array_filter($builds)));

        if ($chromosomes === []) {
            throw new UnsupportedFhirVariantException('it names no chromosome or genomic reference sequence.');
        }
        if (count($chromosomes) > 1 || count($builds) > 1) {
            throw new UnsupportedFhirVariantException('its chromosome, reference sequence and assembly disagree.');
        }

        return [$chromosomes[0], $builds[0] ?? null];
    }

    /** @param array<string, mixed> $component */
    private function chromosomeFromIdentifier(array $component): string
    {
        // LOINC list LL2938-0 numbers chromosomes 1-22, X and Y consecutively from LA21254.
        if (preg_match('/^LA(\d+)-\d$/', (string) $this->loincAnswer($component), $match)) {
            $index = (int) $match[1] - 21253;
            if ($index >= 1 && $index <= 24) {
                return [23 => 'X', 24 => 'Y'][$index] ?? (string) $index;
            }
        }
        if (preg_match('/^(?:chromosome |chr)?([1-9]|1\d|2[0-2]|X|Y|MT)$/i', (string) $this->conceptText($component, preferDisplay: true), $match)) {
            return strtoupper($match[1]);
        }

        throw new UnsupportedFhirVariantException('its chromosome identifier is not recognised.');
    }

    /** @param array<string, mixed> $observation */
    private function position(array $observation): int
    {
        $start = $this->component($observation, '81254-5')['valueRange']['low']['value'] ?? null;
        if (! is_numeric($start) || (float) $start !== floor((float) $start)) {
            throw new UnsupportedFhirVariantException('it has no exact genomic start position.');
        }

        $offset = self::COORDINATE_OFFSET[$this->loincAnswer($this->component($observation, '92822-6'))]
            ?? throw new UnsupportedFhirVariantException('its coordinate system is missing or not recognised.');
        $position = (int) $start + $offset;

        return $position > 0 ? $position : throw new UnsupportedFhirVariantException('its genomic start position is not valid.');
    }

    /** @param array<string, mixed> $observation */
    private function frequency(array $observation): ?float
    {
        $quantity = $this->component($observation, '81258-6')['valueQuantity'] ?? null;
        if ($quantity === null) {
            return null;
        }

        $value = is_array($quantity) ? ($quantity['value'] ?? null) : null;
        $percent = is_array($quantity) && in_array('%', [$quantity['code'] ?? null, $quantity['unit'] ?? null], true);
        $frequency = is_numeric($value) ? (float) $value / ($percent ? 100 : 1) : -1.0;

        return $frequency >= 0 && $frequency <= 1
            ? $frequency
            : throw new UnsupportedFhirVariantException('its allele frequency is not between 0 and 1.');
    }

    /**
     * The specimen identifier, or an MRN this Aurora issued. Other hospitals' MRNs
     * are not used: the same number can belong to a different patient here.
     *
     * @param  array<string, mixed>  $observation
     * @param  array<string, array<string, mixed>>  $resources
     */
    private function sampleId(array $observation, array $resources): ?string
    {
        $specimen = $this->resolve($observation, $observation['specimen']['reference'] ?? null, $resources);
        foreach ([$specimen['identifier'][0] ?? null, $specimen['accessionIdentifier'] ?? null, $observation['specimen']['identifier'] ?? null] as $identifier) {
            if (is_array($identifier) && is_string($identifier['value'] ?? null)) {
                return $identifier['value'];
            }
        }

        $patient = $this->resolve($observation, $observation['subject']['reference'] ?? null, $resources) ?? [];
        foreach ([$observation['subject']['identifier'] ?? null, ...$this->items($patient, 'identifier')] as $identifier) {
            if (is_array($identifier) && ($identifier['system'] ?? null) === self::AURORA_MRN && is_string($identifier['value'] ?? null)) {
                return $identifier['value'];
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $observation
     * @param  array<string, array<string, mixed>>  $resources
     */
    private function subjectKey(array $observation, array $resources): string
    {
        $subject = $observation['subject'] ?? null;
        $resolved = $this->resolve($observation, is_array($subject) ? ($subject['reference'] ?? null) : null, $resources);

        return $resolved['_key'] ?? (string) json_encode($subject);
    }

    /**
     * Final diagnostic implications, by the variant they derive from. Disagreeing
     * classifications (for example per condition) are left for clinical review.
     *
     * @param  array<string, array<string, mixed>>  $resources
     * @return array<string, string>
     */
    private function significanceByVariant(array $resources): array
    {
        $found = [];
        foreach ($resources as $resource) {
            $text = $resource['resourceType'] === 'Observation' && $this->isFinal($resource)
                ? $this->conceptText($this->component($resource, '53037-8'), preferDisplay: true)
                : null;
            if ($text === null) {
                continue;
            }
            foreach ($this->items($resource, 'derivedFrom') as $source) {
                $variant = $this->resolve($resource, $source['reference'] ?? null, $resources);
                if ($variant !== null) {
                    $found[$variant['_key']][strtolower($text)] = $text;
                }
            }
        }

        return array_map(fn (array $texts): string => reset($texts), array_filter($found, fn (array $texts): bool => count($texts) === 1));
    }

    /** @param array<string, mixed> $observation */
    private function isPresent(array $observation): bool
    {
        if ($this->loincAnswer($observation) === self::PRESENT) {
            return true;
        }

        // Aurora reports issued before the Present answer was added carry display text instead.
        return is_string($observation['valueString'] ?? null) && $this->auroraText($observation, 'gene') !== null;
    }

    /** @param array<string, mixed> $resource */
    private function isFinal(array $resource): bool
    {
        return in_array($resource['status'] ?? null, ['final', 'amended', 'corrected'], true);
    }

    /** @param array<string, mixed> $resource */
    private function isVariant(array $resource): bool
    {
        return $resource['resourceType'] === 'Observation' && $this->hasCode($resource['code'] ?? null, self::VARIANT);
    }

    /**
     * @param  array<string, mixed>  $observation
     * @return array<string, mixed>|null
     */
    private function component(array $observation, string $code): ?array
    {
        foreach ($this->items($observation, 'component') as $component) {
            if ($this->hasCode($component['code'] ?? null, $code)) {
                return $component;
            }
        }

        return null;
    }

    /** @param array<string, mixed> $observation */
    private function auroraText(array $observation, string $code): ?string
    {
        foreach ($this->items($observation, 'component') as $component) {
            foreach ($this->items(is_array($component['code'] ?? null) ? $component['code'] : [], 'coding') as $coding) {
                if (($coding['code'] ?? null) === $code
                    && str_ends_with((string) ($coding['system'] ?? ''), '/fhir/CodeSystem/aurora-genomics-components')) {
                    return is_string($component['valueString'] ?? null) ? $component['valueString'] : null;
                }
            }
        }

        return null;
    }

    private function hasCode(mixed $concept, string $code): bool
    {
        foreach ($this->items(is_array($concept) ? $concept : [], 'coding') as $coding) {
            if (($coding['system'] ?? null) === self::LOINC && ($coding['code'] ?? null) === $code) {
                return true;
            }
        }

        return false;
    }

    /** @param array<string, mixed>|null $element */
    private function loincAnswer(?array $element): string
    {
        $concept = $element['valueCodeableConcept'] ?? null;
        foreach ($this->items(is_array($concept) ? $concept : [], 'coding') as $coding) {
            if (($coding['system'] ?? null) === self::LOINC && is_string($coding['code'] ?? null)) {
                return $coding['code'];
            }
        }

        return '';
    }

    /** @param array<string, mixed>|null $element */
    private function conceptText(?array $element, bool $preferDisplay = false): ?string
    {
        $concept = $element['valueCodeableConcept'] ?? null;
        if (! is_array($concept)) {
            return null;
        }

        $coding = $this->items($concept, 'coding')[0] ?? [];
        $candidates = $preferDisplay
            ? [$coding['display'] ?? null, $concept['text'] ?? null]
            : [$coding['code'] ?? null, $coding['display'] ?? null, $concept['text'] ?? null];
        foreach ($candidates as $candidate) {
            if (is_string($candidate) && trim($candidate) !== '') {
                return mb_substr(trim($candidate), 0, 200);
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $parent
     * @return list<array<string, mixed>>
     */
    private function items(array $parent, string $key): array
    {
        return is_array($parent[$key] ?? null) ? array_values(array_filter($parent[$key], 'is_array')) : [];
    }
}
