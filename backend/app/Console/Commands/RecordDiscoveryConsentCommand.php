<?php

namespace App\Console\Commands;

use App\Models\DiscoveryConsentEvent;
use App\Models\User;
use App\Services\Discovery\DiscoveryChannel;
use App\Services\Discovery\DiscoveryConsent;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use InvalidArgumentException;

class RecordDiscoveryConsentCommand extends Command
{
    protected $signature = 'discovery:consent
        {action : grant, withdraw or status}
        {patient : Aurora clinical patient id (not the MRN)}
        {channel : beacon or mme}
        {--by= : Email of the active Aurora user recording the decision}
        {--document-version= : Version of the consent document (grant only)}
        {--expires= : First day the opt-in no longer applies, as YYYY-MM-DD (grant only)}';

    protected $description = 'Record or show one patient\'s opt-in to Beacon or Matchmaker Exchange';

    public function handle(DiscoveryConsent $consent): int
    {
        try {
            $patient = filter_var($this->argument('patient'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
            if ($patient === false) {
                throw new InvalidArgumentException('The patient id must be a positive number.');
            }
            $channel = DiscoveryChannel::tryFrom((string) $this->argument('channel'))
                ?? throw new InvalidArgumentException('The channel must be beacon or mme.');

            match ($this->argument('action')) {
                'grant' => $consent->grant(
                    $patient, $channel, $this->recorder(), (string) $this->option('document-version'), $this->expiry(),
                ),
                'withdraw' => $consent->withdraw($patient, $channel, $this->recorder()),
                'status' => null,
                default => throw new InvalidArgumentException('The action must be grant, withdraw or status.'),
            };
        } catch (InvalidArgumentException $e) {
            $this->error($e->getMessage().' Nothing was recorded.');

            return self::FAILURE;
        }

        $this->describe($patient, $channel, $consent->latest($patient, $channel), $consent->isGranted($patient, $channel));

        return self::SUCCESS;
    }

    private function recorder(): User
    {
        $email = (string) $this->option('by');

        return User::where('email', $email)->first()
            ?? throw new InvalidArgumentException('--by must be the email of an Aurora user.');
    }

    private function expiry(): Carbon
    {
        $value = (string) $this->option('expires');
        // Compared back, because PHP turns 2027-02-31 into 3 March.
        if (! Carbon::hasFormat($value, 'Y-m-d') || ($date = Carbon::createFromFormat('!Y-m-d', $value))->format('Y-m-d') !== $value) {
            throw new InvalidArgumentException('--expires must be a date such as 2027-06-30.');
        }

        return $date;
    }

    private function describe(int $patient, DiscoveryChannel $channel, ?DiscoveryConsentEvent $event, bool $granted): void
    {
        $this->line("Patient {$patient}, {$channel->value}: ".($granted ? 'SHARED' : 'NOT SHARED'));
        if ($event === null) {
            $this->line('No decision is recorded.');

            return;
        }
        $this->line("Latest event: {$event->action}, recorded {$event->recorded_at->toIso8601String()} by {$event->recorded_by_email}");
        if ($event->action === DiscoveryConsentEvent::GRANT) {
            $this->line("Document version {$event->document_version}, expires {$event->expires_at->toIso8601String()}");
        }
    }
}
