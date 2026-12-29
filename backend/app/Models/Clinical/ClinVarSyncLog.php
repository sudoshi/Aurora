<?php

namespace App\Models\Clinical;

use Illuminate\Database\Eloquent\Model;

class ClinVarSyncLog extends Model
{
    protected $table = 'clinical.clinvar_sync_log';

    protected $fillable = [
        'genome_build',
        'papu_only',
        'source_url',
        'status',
        'variants_inserted',
        'variants_updated',
        'variants_skipped',
        'variants_retired',
        'error_message',
        'started_at',
        'finished_at',
    ];

    protected function casts(): array
    {
        return [
            'papu_only' => 'boolean',
            'variants_inserted' => 'integer',
            'variants_updated' => 'integer',
            'variants_skipped' => 'integer',
            'variants_retired' => 'integer',
            'started_at' => 'datetime',
            'finished_at' => 'datetime',
        ];
    }
}
