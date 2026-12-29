<?php

namespace App\Services\Beacon;

use App\Models\Clinical\GenomicVariant;
use App\Services\Discovery\DisclosureLog;
use App\Services\Discovery\DiscoveryChannel;
use App\Services\Discovery\DiscoveryConsent;
use App\Services\Genomics\GenomeBuild;

class BeaconService
{
    private const MINIMUM_GROUP = 5;

    public function __construct(private DiscoveryConsent $consent, private DisclosureLog $disclosures) {}

    private function meta(string $returnedGranularity = 'boolean', array $received = []): array
    {
        return [
            'beaconId' => config('services.beacon.id'),
            'apiVersion' => 'v2.0.0',
            'returnedSchemas' => [],
            'returnedGranularity' => $returnedGranularity,
            'receivedRequestSummary' => $received,
        ];
    }

    public function queryGVariants(array $params, string $granularity): array
    {
        // Repeated query parameters arrive as arrays; none of these accept a list.
        $scalars = array_filter($params, 'is_scalar');
        $chr = $this->chromosome((string) ($scalars['referenceName'] ?? ''));
        $start = isset($scalars['start']) ? (int) $scalars['start'] : null;
        $assembly = $scalars['assemblyId'] ?? null;

        $query = GenomicVariant::query()
            ->whereIn('patient_id', $this->consent->grantedPatientIds(DiscoveryChannel::BEACON))
            ->where('chromosome', $chr)
            ->when($start !== null, fn ($q) => $q->where('position', $start + 1))
            ->when(! empty($scalars['referenceBases']), fn ($q) => $q->where('ref_allele', $scalars['referenceBases']))
            ->when(! empty($scalars['alternateBases']), fn ($q) => $q->where('alt_allele', $scalars['alternateBases']))
            // Neither an unrecognised assembly nor a variant of unknown build can match.
            ->when($assembly !== null, fn ($q) => $q->where('genome_build', GenomeBuild::normalize((string) $assembly) ?? ''));
        BeaconFilters::apply($query, $params['filters'] ?? null);

        // Count people, not rows: one patient's repeated uploads are not a cohort.
        $count = (clone $query)->distinct()->count('patient_id');

        // k-anonymity (D2): a "yes" for an ultra-rare variant is itself
        // identifying, so cohorts smaller than the threshold are not disclosed —
        // neither existence nor count is revealed below k.
        $k = $this->minimumGroup();
        $disclosed = $count >= $k;

        $this->disclosures->beaconAnswer($disclosed);

        $summary = ['exists' => $disclosed];
        if ($granularity === 'count') {
            // Rounded down to a multiple of k: exact totals would let two filtered
            // queries reveal a suppressed group by subtraction.
            $summary['numTotalResults'] = $disclosed ? $count - ($count % $k) : 0;
        }

        return [
            'meta' => $this->meta($granularity, $params),
            'responseSummary' => $summary,
        ];
    }

    /** Configuration can raise the threshold. Only automated tests can lower it. */
    private function minimumGroup(): int
    {
        $configured = (int) config('services.beacon.k_anonymity');

        return app()->runningUnitTests() && $configured >= 1
            ? $configured
            : max(self::MINIMUM_GROUP, $configured);
    }

    private function chromosome(string $referenceName): string
    {
        if (preg_match('/^(?:refseq:)?NC_0*(\d+)(?:\.\d+)?$/i', $referenceName, $match)) {
            return match ($match[1]) {
                '23' => 'X',
                '24' => 'Y',
                '12920' => 'MT',
                default => $match[1],
            };
        }

        return (string) preg_replace('/^chr/i', '', $referenceName);
    }

    public function info(): array
    {
        return [
            'meta' => $this->meta(),
            'response' => [
                'id' => config('services.beacon.id'),
                'name' => config('services.beacon.name'),
                'apiVersion' => 'v2.0.0',
                'environment' => 'prod',
                'organization' => [
                    'id' => config('services.beacon.org_id'),
                    'name' => config('services.beacon.org_name'),
                ],
                'welcomeUrl' => config('services.beacon.welcome_url'),
            ],
        ];
    }

    public function serviceInfo(): array
    {
        return [
            'id' => config('services.beacon.id'),
            'name' => config('services.beacon.name'),
            'type' => [
                'group' => 'org.ga4gh',
                'artifact' => 'beacon',
                'version' => '2.0.0',
            ],
            'organization' => [
                'name' => config('services.beacon.org_name'),
                'url' => config('services.beacon.welcome_url'),
            ],
            'version' => '2.0.0',
        ];
    }

    public function configuration(): array
    {
        return [
            'meta' => $this->meta(),
            'response' => [
                '$schema' => 'https://raw.githubusercontent.com/ga4gh-beacon/beacon-v2/main/framework/json/configuration/beaconConfigurationSchema.json',
                'maturityAttributes' => ['productionStatus' => 'DEV'],
                'entryTypes' => $this->entryTypeDefs(),
            ],
        ];
    }

    public function map(): array
    {
        return [
            'meta' => $this->meta(),
            'response' => [
                'endpointSets' => [
                    'genomicVariant' => [
                        'entryType' => 'genomicVariant',
                        'rootUrl' => url('/api/beacon/g_variants'),
                    ],
                ],
            ],
        ];
    }

    public function entryTypes(): array
    {
        return [
            'meta' => $this->meta(),
            'response' => [
                'entryTypes' => $this->entryTypeDefs(),
            ],
        ];
    }

    private function entryTypeDefs(): array
    {
        return [
            'genomicVariant' => [
                'id' => 'genomicVariant',
                'name' => 'Genomic Variant',
                'ontologyTermForThisType' => [
                    'id' => 'ENSGLOSSARY:0000092',
                    'label' => 'Genomic Variant',
                ],
                'defaultSchema' => [
                    'id' => 'ga4gh-beacon-variant-v2.0.0',
                    'name' => 'Default schema for a genomic variant',
                ],
            ],
        ];
    }

    /** @return array<string, mixed> Beacon v2 error envelope */
    public function error(int $code, string $message): array
    {
        return [
            'meta' => $this->meta(),
            'error' => ['errorCode' => $code, 'errorMessage' => $message],
        ];
    }

    public function filteringTerms(): array
    {
        return [
            'meta' => $this->meta(),
            'response' => [
                'filteringTerms' => BeaconFilters::declared(),
                'resources' => BeaconFilters::resources(),
            ],
        ];
    }
}
