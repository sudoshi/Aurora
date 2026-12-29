<?php

namespace App\Jobs;

use App\Services\Genomics\ClinVarSyncService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Cache;
use Throwable;

/** Keep the full import off the HTTP worker and do not retry a partial job automatically. */
final class SyncClinVar implements ShouldQueue
{
    use Queueable;

    public const STATE = 'genomics:clinvar:full-sync';

    public const TIMEOUT = 3600;

    public int $timeout = self::TIMEOUT;

    public int $tries = 1;

    public bool $failOnTimeout = true;

    public function __construct(public readonly string $id)
    {
        $this->onQueue('genomics');
    }

    public function handle(ClinVarSyncService $service): void
    {
        // If delivery was delayed past the lease, an operator may already have
        // scheduled a newer run. Do not start the obsolete import.
        if (Cache::get(self::STATE.'.pending') !== $this->id) {
            return;
        }
        if (config('beta.synthetic')) {
            $this->failed();

            return;
        }
        Cache::put(self::STATE.'.pending', $this->id, self::TIMEOUT + 60);
        Cache::put(self::STATE, 'running', self::TIMEOUT + 60);

        try {
            $service->sync(false, ClinVarSyncService::BUILD);
            Cache::forget(self::STATE);
            Cache::forget(self::STATE.'.pending');
        } catch (Throwable $e) {
            $this->failed();
            throw $e;
        }
    }

    public function failed(?Throwable $error = null): void
    {
        if (Cache::get(self::STATE.'.pending') === $this->id) {
            Cache::put(self::STATE, 'failed', 300);
            Cache::forget(self::STATE.'.pending');
        }
    }
}
