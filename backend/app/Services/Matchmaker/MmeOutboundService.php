<?php

namespace App\Services\Matchmaker;

use App\Models\DiagnosticOdyssey;
use App\Models\MmeMatch;
use App\Models\MmePeer;
use App\Services\Discovery\DisclosureLog;
use App\Services\Discovery\DisclosureNotRecordedException;
use App\Services\Discovery\DiscoveryChannel;
use App\Services\Discovery\DiscoveryConsent;
use App\Services\Discovery\DiscoveryOptInRequiredException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class MmeOutboundService
{
    public function __construct(private MmeProfileSerializer $serializer, private DiscoveryConsent $consent, private DisclosureLog $disclosures) {}

    /**
     * @throws DiscoveryOptInRequiredException rather than reporting an unsent search as "no matches"
     * @throws DisclosureNotRecordedException and stops, because nothing may be sent without a record
     */
    public function searchForOdyssey(DiagnosticOdyssey $odyssey): int
    {
        if (! $this->isGranted($odyssey)) {
            throw new DiscoveryOptInRequiredException(DiscoveryChannel::MME);
        }

        $profile = $this->serializer->serialize($odyssey);
        $created = 0;

        foreach (MmePeer::query()->active()->outbound()->get() as $peer) {
            // A slow peer can hold the loop for 20 seconds, so ask again before each send.
            $exchange = $this->disclosures->startSending($odyssey, $peer);
            if ($exchange === null) {
                Log::warning('MME outbound stopped: opt-in ended during the search', ['odyssey_id' => $odyssey->id]);

                break;
            }

            $outcome = 'unconfirmed';
            try {
                $response = Http::timeout(20)
                    // A redirect would pass the profile and token to an address that is not on record.
                    ->withoutRedirecting()
                    ->withBody(json_encode($profile), 'application/vnd.ga4gh.matchmaker.v1.0+json')
                    ->withHeaders([
                        'X-Auth-Token' => $peer->auth_token,
                        'Accept' => 'application/vnd.ga4gh.matchmaker.v1.0+json',
                    ])
                    ->post(rtrim($peer->base_url, '/').'/match');

                $outcome = $response->successful() ? 'delivered' : 'refused';
                if (! $response->successful()) {
                    Log::warning('MME outbound non-success', [
                        'peer_id' => $peer->id,
                        'status' => $response->status(),
                    ]);

                    continue;
                }

                foreach ((array) $response->json('results') as $result) {
                    if (! is_array($result) || ! is_array($result['patient'] ?? null)) {
                        continue;
                    }

                    $patientId = $result['patient']['id'] ?? null;

                    // Dedupe: skip if an identical remote patient is already stored for this odyssey+peer
                    if (MmeMatch::where('odyssey_id', $odyssey->id)
                        ->where('peer_id', $peer->id)
                        ->where('matched_profile->id', $patientId)
                        ->exists()) {
                        continue;
                    }

                    MmeMatch::create([
                        'odyssey_id' => $odyssey->id,
                        'peer_id' => $peer->id,
                        'direction' => 'outbound',
                        'score' => $this->score($result),
                        'matched_label' => $this->text($result['patient']['label'] ?? null),
                        'matched_contact_name' => $this->text($result['patient']['contact']['name'] ?? null),
                        'matched_contact_href' => $this->contactHref($result['patient']['contact']['href'] ?? null),
                        'matched_profile' => $result['patient'],
                        'status' => 'new',
                    ]);

                    $created++;
                }
            } catch (\Throwable $e) {
                Log::warning('MME outbound error', [
                    'peer_id' => $peer->id,
                    'error' => $e->getMessage(),
                ]);

                continue;
            } finally {
                $this->disclosures->outcome($exchange, $outcome, $odyssey, $peer);
            }
        }

        return $created;
    }

    private function isGranted(DiagnosticOdyssey $odyssey): bool
    {
        return $this->consent->isGranted((int) $odyssey->patient_id, DiscoveryChannel::MME);
    }

    /** @param array<string,mixed> $result */
    private function score(array $result): float
    {
        $score = $result['score']['patient'] ?? 0;

        return is_numeric($score) ? max(0.0, min(1.0, (float) $score)) : 0.0;
    }

    private function text(mixed $value): ?string
    {
        return is_string($value) ? mb_substr($value, 0, 255) : null;
    }

    /** The UI renders this as a link, so only schemes that cannot run script are kept. */
    private function contactHref(mixed $value): ?string
    {
        return is_string($value) && strlen($value) <= 255 && preg_match('/^(https?:\/\/|mailto:)\S+$/i', $value)
            ? $value
            : null;
    }
}
