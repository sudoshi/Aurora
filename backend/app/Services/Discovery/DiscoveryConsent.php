<?php

namespace App\Services\Discovery;

use App\Models\Clinical\ClinicalPatient;
use App\Models\DiscoveryConsentEvent;
use App\Models\User;
use DateTimeInterface;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/** The only way to record, and to check, a patient's opt-in to Beacon or Matchmaker Exchange. */
class DiscoveryConsent
{
    public function grant(
        int $patientId, DiscoveryChannel $channel, User $by, string $documentVersion, DateTimeInterface $expiresAt,
    ): DiscoveryConsentEvent {
        if (trim($documentVersion) === '' || mb_strlen($documentVersion) > 100) {
            throw new InvalidArgumentException('A consent document version of at most 100 characters is required.');
        }
        if ($expiresAt <= now()) {
            throw new InvalidArgumentException('The expiry must be in the future.');
        }

        return $this->record($patientId, $channel, $by, [
            'action' => DiscoveryConsentEvent::GRANT,
            'document_version' => trim($documentVersion),
            'expires_at' => $expiresAt,
        ]);
    }

    /** Always accepted, even without a grant, so a refusal can be recorded too. */
    public function withdraw(int $patientId, DiscoveryChannel $channel, User $by): DiscoveryConsentEvent
    {
        return $this->record($patientId, $channel, $by, ['action' => DiscoveryConsentEvent::WITHDRAW]);
    }

    public function latest(int $patientId, DiscoveryChannel $channel): ?DiscoveryConsentEvent
    {
        return DiscoveryConsentEvent::where('patient_id', $patientId)->where('channel', $channel)
            ->orderByDesc('id')->first();
    }

    public function isGranted(int $patientId, DiscoveryChannel $channel): bool
    {
        return $this->grantedPatientIds($channel)->where('patient_id', $patientId)->exists();
    }

    /** Subquery of patients whose latest event for the channel is an unexpired grant. */
    public function grantedPatientIds(DiscoveryChannel $channel): Builder
    {
        $latest = DB::table('app.discovery_consent_events')
            ->selectRaw('DISTINCT ON (patient_id) patient_id, action, expires_at')
            ->where('channel', $channel->value)
            ->orderBy('patient_id')->orderByDesc('id');

        return DB::query()->fromSub($latest, 'latest_consent')->select('patient_id')
            ->where('action', DiscoveryConsentEvent::GRANT)
            ->where('expires_at', '>', now());
    }

    /** @param array<string, mixed> $event */
    private function record(int $patientId, DiscoveryChannel $channel, User $by, array $event): DiscoveryConsentEvent
    {
        if (! $by->is_active) {
            throw new InvalidArgumentException('The recording user must be active.');
        }

        return DB::transaction(function () use ($patientId, $channel, $by, $event): DiscoveryConsentEvent {
            // The lock makes event ids follow commit order, so the latest id is the latest decision.
            if (ClinicalPatient::query()->lockForUpdate()->find($patientId, ['id']) === null) {
                throw new InvalidArgumentException("Patient {$patientId} does not exist.");
            }

            return DiscoveryConsentEvent::create([
                ...$event,
                'patient_id' => $patientId,
                'channel' => $channel,
                'recorded_by' => $by->id,
                'recorded_by_email' => $by->email,
                'recorded_at' => now(),
            ]);
        });
    }
}
