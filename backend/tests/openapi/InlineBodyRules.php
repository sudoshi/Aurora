<?php

namespace Tests\openapi;

use Knuckles\Camel\Extraction\ExtractedEndpointData;

/** Inline validation rules for requests that carry their input in the body. */
final class InlineBodyRules extends InlineRules
{
    public function __invoke(ExtractedEndpointData $endpointData, array $routeRules = []): ?array
    {
        return ! $this->readsQuery($endpointData) ? parent::__invoke($endpointData, $routeRules) : [];
    }
}
