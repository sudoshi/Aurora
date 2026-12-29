<?php

namespace App\Models;

use App\Services\Discovery\DiscoveryChannel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One append-only entry in the log of what left Aurora through Beacon or Matchmaker Exchange.
 * It holds references only, never what was shared. Write entries through DisclosureLog.
 */
class DiscoveryDisclosure extends Model
{
    protected $table = 'app.discovery_disclosures';

    public $timestamps = false;

    protected $fillable = [
        'exchange_id',
        'channel',
        'direction',
        'event',
        'peer_id',
        'patient_id',
        'odyssey_id',
        'occurred_at',
    ];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'channel' => DiscoveryChannel::class,
            'occurred_at' => 'datetime',
        ];
    }

    public function peer(): BelongsTo
    {
        return $this->belongsTo(MmePeer::class, 'peer_id');
    }
}
