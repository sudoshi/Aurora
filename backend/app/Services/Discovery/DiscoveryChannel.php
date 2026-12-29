<?php

namespace App\Services\Discovery;

enum DiscoveryChannel: string
{
    case BEACON = 'beacon';
    case MME = 'mme';
}
