<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

/** Internal service requests never reuse a browser session or a relay credential. */
final class AiServiceClient
{
    public static function request(): PendingRequest
    {
        $token = config('services.ai.token');
        if (! is_string($token) || strlen(trim($token)) < 32) {
            throw new ConnectionException('The AI service identity is not configured.');
        }

        $client = Http::acceptJson()->withoutRedirecting()->withToken(trim($token));
        $requestId = request()->header('X-Request-Id');
        if (is_string($requestId) && $requestId !== '') {
            $client->withHeader('X-Request-Id', $requestId);
        }

        return $client;
    }
}
