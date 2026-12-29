<?php

namespace App\Services\Matchmaker;

use App\Models\Clinical\GenomicVariant;
use App\Models\DiagnosticOdyssey;
use App\Models\MmePeer;
use App\Services\Discovery\DisclosureLog;
use App\Services\Discovery\DisclosureNotRecordedException;
use App\Services\Discovery\DiscoveryChannel;
use App\Services\Discovery\DiscoveryConsent;

class MmeMatchService
{
    public function __construct(private MmeProfileSerializer $serializer, private DiscoveryConsent $consent, private DisclosureLog $disclosures) {}

    /**
     * The answer for a peer, recorded before it is returned.
     *
     * @param  array<string,mixed>  $request
     * @param  MmePeer|null  $peer  defaults to the peer that authenticated the current request
     * @return array<string,mixed>
     */
    public function resultsEnvelope(array $request, ?MmePeer $peer = null): array
    {
        $peer ??= request()->attributes->get('mmePeer');
        if (! $peer instanceof MmePeer) {
            throw new DisclosureNotRecordedException;
        }
        $matches = $this->match($request);
        $allowed = $this->disclosures->returning(array_column($matches, 'odyssey'), $peer);
        $matches = array_filter($matches, fn ($m) => in_array($m['odyssey']->id, $allowed, true));

        return array_filter(
            ['results' => array_column($matches, 'result'), 'disclaimer' => config('services.mme.disclaimer')],
            fn ($v) => $v !== null,
        );
    }

    /**
     * For use inside Aurora only: this is not recorded. Answer peers with resultsEnvelope().
     *
     * @param  array<string,mixed>  $request
     * @return list<array<string,mixed>>
     */
    public function matchAgainstLocal(array $request): array
    {
        return array_column($this->match($request), 'result');
    }

    /**
     * @param  array<string,mixed>  $request
     * @return list<array{odyssey: DiagnosticOdyssey, result: array<string,mixed>}>
     */
    private function match(array $request): array
    {
        $reqFeatures = collect($request['patient']['features'] ?? [])
            ->filter(fn ($f) => ($f['observed'] ?? 'yes') !== 'no')
            ->pluck('id')->filter()->map('strval')->unique();
        $reqGenes = collect($request['patient']['genomicFeatures'] ?? [])
            ->pluck('gene.id')->filter()->map(fn ($g) => strtoupper((string) $g))
            ->reject(fn (string $g) => $g === GenomicVariant::UNKNOWN_GENE)->unique();

        if ($reqFeatures->isEmpty() && $reqGenes->isEmpty()) {
            return [];
        }

        $results = [];
        DiagnosticOdyssey::with('phenotypeFeatures')->whereHas('phenotypeFeatures')
            ->whereIn('patient_id', $this->consent->grantedPatientIds(DiscoveryChannel::MME))
            ->chunkById(200, function ($odysseys) use (&$results, $reqFeatures, $reqGenes) {
                foreach ($odysseys as $odyssey) {
                    $localObserved = $odyssey->phenotypeFeatures->where('excluded', false)->pluck('hpo_id')->filter()->map('strval')->unique();
                    $union = $reqFeatures->merge($localObserved)->unique();
                    $shared = $reqFeatures->intersect($localObserved);
                    $pheno = $union->isEmpty() ? 0.0 : $shared->count() / $union->count();

                    $localGenes = GenomicVariant::where('patient_id', $odyssey->patient_id)->whereNotNull('gene')
                        ->pluck('gene')->map(fn ($g) => strtoupper((string) $g))->unique();
                    $geneMatch = $reqGenes->intersect($localGenes)->isNotEmpty() ? 1.0 : 0.0;

                    $score = round(0.6 * $pheno + 0.4 * $geneMatch, 4);
                    if ($score >= 0.05) {
                        $results[] = ['odyssey' => $odyssey, 'score' => $score];
                    }
                }
            });

        usort($results, fn ($a, $b) => $b['score'] <=> $a['score']);

        // Scoring takes time, so drop anyone who withdrew while it ran.
        $granted = $this->consent->grantedPatientIds(DiscoveryChannel::MME)
            ->whereIn('patient_id', array_map(fn ($r) => $r['odyssey']->patient_id, $results))
            ->pluck('patient_id')->all();
        $results = array_filter($results, fn ($r) => in_array($r['odyssey']->patient_id, $granted));

        return collect(array_slice($results, 0, 50))->map(fn ($r) => [
            'odyssey' => $r['odyssey'],
            'result' => [
                'score' => ['patient' => $r['score']],
                'patient' => $this->serializer->serialize($r['odyssey'])['patient'],
            ],
        ])->all();
    }
}
