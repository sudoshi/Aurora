<?php

namespace Tests\openapi;

use Knuckles\Camel\Extraction\ExtractedEndpointData;
use Knuckles\Scribe\Extracting\Strategies\Strategy;

/** Marks an endpoint as authenticated when its route uses auth:sanctum. */
final class SanctumMetadata extends Strategy
{
    /**
     * @param  array<string, mixed>  $settings
     * @return array{authenticated: bool}
     */
    public function __invoke(ExtractedEndpointData $endpointData, array $settings = []): array
    {
        return ['authenticated' => RouteAuth::usesSanctum($endpointData->route)];
    }
}
