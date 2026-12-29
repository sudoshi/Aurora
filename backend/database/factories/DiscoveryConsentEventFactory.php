<?php

namespace Database\Factories;

use App\Models\Clinical\ClinicalPatient;
use App\Models\DiscoveryConsentEvent;
use App\Services\Discovery\DiscoveryChannel;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Database\Eloquent\Model;

/** @extends Factory<DiscoveryConsentEvent> */
class DiscoveryConsentEventFactory extends Factory
{
    protected $model = DiscoveryConsentEvent::class;

    public function definition(): array
    {
        return [
            'patient_id' => ClinicalPatient::factory(),
            'channel' => DiscoveryChannel::BEACON,
            'action' => DiscoveryConsentEvent::GRANT,
            'document_version' => 'synthetic-v1',
            'expires_at' => now()->addYear(),
            'recorded_by' => 1,
            'recorded_by_email' => 'operator@example.org',
            'recorded_at' => now(),
        ];
    }

    /**
     * Opt in the patient behind each record, such as a variant or an odyssey.
     *
     * @template T of Model|iterable<Model>
     *
     * @param  T  $records
     * @return T
     */
    public static function optIn(Model|iterable $records, DiscoveryChannel $channel): Model|iterable
    {
        foreach (collect($records instanceof Model ? [$records] : $records)->pluck('patient_id')->unique() as $id) {
            DiscoveryConsentEvent::factory()->create(['patient_id' => $id, 'channel' => $channel]);
        }

        return $records;
    }
}
