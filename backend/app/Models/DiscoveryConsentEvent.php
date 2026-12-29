<?php

namespace App\Models;

use App\Services\Discovery\DiscoveryChannel;
use Database\Factories\DiscoveryConsentEventFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

/**
 * One opt-in or withdrawal for one patient and channel. The latest event decides.
 * A database trigger rejects updates and deletes. Record events through DiscoveryConsent.
 */
class DiscoveryConsentEvent extends Model
{
    /** @use HasFactory<DiscoveryConsentEventFactory> */
    use HasFactory;

    public const GRANT = 'grant';

    public const WITHDRAW = 'withdraw';

    protected $table = 'app.discovery_consent_events';

    public $timestamps = false;

    protected $fillable = [
        'patient_id',
        'channel',
        'action',
        'document_version',
        'expires_at',
        'recorded_by',
        'recorded_by_email',
        'recorded_at',
    ];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'channel' => DiscoveryChannel::class,
            'expires_at' => 'datetime',
            'recorded_at' => 'datetime',
        ];
    }
}
