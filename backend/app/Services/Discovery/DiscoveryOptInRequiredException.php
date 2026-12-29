<?php

namespace App\Services\Discovery;

use Symfony\Component\HttpKernel\Exception\HttpException;

class DiscoveryOptInRequiredException extends HttpException
{
    public function __construct(DiscoveryChannel $channel)
    {
        $name = $channel === DiscoveryChannel::MME ? 'Matchmaker Exchange' : 'Beacon';
        parent::__construct(403, "This patient has no current opt-in for {$name}. Nothing was sent.");
    }
}
