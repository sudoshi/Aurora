<?php

namespace App\Services\Discovery;

use App\Models\Clinical\ClinicalPatient;
use App\Models\DiagnosticOdyssey;
use App\Models\DiscoveryDisclosure;
use App\Models\MmePeer;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/**
 * Records every disclosure before it happens. If the record cannot be written, these
 * methods throw and the caller must share nothing. Do not call them inside a wider
 * transaction: a rollback would erase the record of something already shared.
 */
class DisclosureLog
{
    public function __construct(private DiscoveryConsent $consent) {}

    /** @return string|null id to pass to outcome(), or null if the patient has no current opt-in */
    public function startSending(DiagnosticOdyssey $odyssey, MmePeer $peer): ?string
    {
        return $this->write(function () use ($odyssey, $peer): ?string {
            if ($this->lockGranted([(int) $odyssey->patient_id]) === []) {
                return null;
            }
            $exchange = (string) Str::uuid();
            $this->append($exchange, 'outbound', 'sending', $peer, $odyssey);

            return $exchange;
        });
    }

    /**
     * Records how the peer answered. The start is already on record, so a failure here
     * loses only the outcome, and the report then treats the profile as possibly received.
     *
     * @param  'delivered'|'refused'|'unconfirmed'  $event
     */
    public function outcome(string $exchange, string $event, DiagnosticOdyssey $odyssey, MmePeer $peer): void
    {
        try {
            $this->write(fn () => $this->append($exchange, 'outbound', $event, $peer, $odyssey));
        } catch (DisclosureNotRecordedException $e) {
            Log::error('MME outcome not recorded', ['exchange_id' => $exchange, 'peer_id' => $peer->id]);
        }
    }

    /**
     * Records which cases an incoming request is about to receive.
     *
     * @param  iterable<DiagnosticOdyssey>  $odysseys
     * @return list<int> ids of the odysseys that may be returned; drop any others
     */
    public function returning(iterable $odysseys, MmePeer $peer): array
    {
        return $this->write(function () use ($odysseys, $peer): array {
            $odysseys = collect($odysseys);
            $granted = $this->lockGranted($odysseys->pluck('patient_id')->map(intval(...))->all());
            $allowed = $odysseys->filter(fn (DiagnosticOdyssey $o) => in_array((int) $o->patient_id, $granted, true));

            $exchange = (string) Str::uuid();
            $allowed->each(fn (DiagnosticOdyssey $o) => $this->append($exchange, 'inbound', 'returned', $peer, $o));
            if ($allowed->isEmpty()) {
                $this->append($exchange, 'inbound', 'no_match', $peer);
            }

            return $allowed->pluck('id')->values()->all();
        });
    }

    /** Beacon callers are anonymous and answers are about groups, so only the answer is recorded. */
    public function beaconAnswer(bool $exists): void
    {
        $this->write(fn () => DiscoveryDisclosure::create([
            'exchange_id' => (string) Str::uuid(),
            'channel' => DiscoveryChannel::BEACON,
            'direction' => 'inbound',
            'event' => $exists ? 'answered_yes' : 'answered_no',
            'occurred_at' => now(),
        ]));
    }

    /**
     * Locks the patients until the record is committed. Recording a withdrawal takes the
     * same lock, so each disclosure falls clearly before or after it.
     *
     * @param  list<int>  $patientIds
     * @return list<int>
     */
    private function lockGranted(array $patientIds): array
    {
        ClinicalPatient::whereIn('id', $patientIds)->orderBy('id')->sharedLock()->get(['id']);

        return $this->consent->grantedPatientIds(DiscoveryChannel::MME)
            ->whereIn('patient_id', $patientIds)->pluck('patient_id')->map(intval(...))->all();
    }

    private function append(string $exchange, string $direction, string $event, MmePeer $peer, ?DiagnosticOdyssey $odyssey = null): void
    {
        DiscoveryDisclosure::create([
            'exchange_id' => $exchange,
            'channel' => DiscoveryChannel::MME,
            'direction' => $direction,
            'event' => $event,
            'peer_id' => $peer->id,
            'patient_id' => $odyssey?->patient_id,
            'odyssey_id' => $odyssey?->id,
            'occurred_at' => now(),
        ]);
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $entry
     * @return T
     */
    private function write(Closure $entry): mixed
    {
        try {
            return DB::transaction($entry);
        } catch (Throwable $e) {
            throw new DisclosureNotRecordedException($e);
        }
    }
}
