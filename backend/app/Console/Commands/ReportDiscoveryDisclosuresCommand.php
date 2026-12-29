<?php

namespace App\Console\Commands;

use App\Models\Clinical\ClinicalPatient;
use App\Models\DiscoveryDisclosure;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\Discovery\DiscoveryChannel;
use App\Services\Discovery\DiscoveryConsent;
use Illuminate\Console\Command;
use Illuminate\Support\Collection;

class ReportDiscoveryDisclosuresCommand extends Command
{
    protected $signature = 'discovery:disclosures
        {patient : Aurora clinical patient id (not the MRN)}
        {--by= : Email of the active Aurora administrator asking}';

    protected $description = 'List the Matchmaker Exchange peers that may hold a patient\'s profile, to handle a withdrawal';

    public function handle(DiscoveryConsent $consent): int
    {
        $operator = User::where('email', (string) $this->option('by'))->where('is_active', true)->first();
        if ($operator === null || ! $operator->hasAnyRole(['admin', 'super-admin'])) {
            $this->error('--by must be the email of an active Aurora administrator.');

            return self::FAILURE;
        }
        $patient = filter_var($this->argument('patient'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($patient === false || ! ClinicalPatient::whereKey($patient)->exists()) {
            $this->error('No patient has that id.');

            return self::FAILURE;
        }

        // Recorded first: if this fails, the report is not shown.
        UserAuditLog::create([
            'user_id' => $operator->id,
            'action' => 'phi_access',
            'feature' => 'discovery_disclosures',
            'metadata' => ['patient_id' => $patient, 'source' => 'console'],
            'occurred_at' => now(),
        ]);

        $latest = $consent->latest($patient, DiscoveryChannel::MME);
        $this->line("Patient {$patient}, Matchmaker Exchange: ".($consent->isGranted($patient, DiscoveryChannel::MME) ? 'SHARED' : 'NOT SHARED')
            .($latest ? " (latest decision: {$latest->action}, {$latest->recorded_at->toIso8601String()})" : ''));

        $entries = DiscoveryDisclosure::with('peer')->where('patient_id', $patient)->orderBy('id')->get();
        if ($entries->isEmpty()) {
            $this->line('No disclosure to a peer is on record.');
        } else {
            $this->table(
                ['Peer', 'Name', 'Contact', 'How', 'Times', 'First', 'Last', 'Last outcome', 'Odysseys'],
                $entries->groupBy(fn (DiscoveryDisclosure $e) => "{$e->peer_id}:{$e->direction}")->map($this->summarize(...))->values()->all(),
            );
            $this->line('Treat every peer listed as holding the profile, whatever the outcome.');
        }
        $this->line('Not covered: exchanges before this log was installed, and Beacon answers, which are about groups.');

        return self::SUCCESS;
    }

    /**
     * @param  Collection<int, DiscoveryDisclosure>  $entries  for one peer and direction
     * @return list<int|string>
     */
    private function summarize(Collection $entries): array
    {
        $exchanges = $entries->groupBy('exchange_id');
        $peer = $entries->first()->peer;
        $last = $exchanges->last()->last()->event;

        return [
            $peer->id,
            $peer->name.($peer->active ? '' : ' (inactive)'),
            $peer->contact_email ?? '-',
            $entries->first()->direction === 'outbound' ? 'sent by Aurora' : 'returned to a peer request',
            $exchanges->count(),
            $exchanges->first()->first()->occurred_at->toIso8601String(),
            $exchanges->last()->first()->occurred_at->toIso8601String(),
            $last === 'sending' ? 'unknown' : $last,
            $entries->pluck('odyssey_id')->unique()->sort()->implode(', '),
        ];
    }
}
