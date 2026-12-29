<?php

namespace App\Services\Fhir;

use Carbon\CarbonImmutable;
use DateTimeInterface;
use Throwable;

/**
 * FHIR R4 primitive formatting shared by every outbound projection.
 */
final class FhirValue
{
    /** Identifier.system must be an absolute URI; local labels get an Aurora URN. */
    public static function systemUri(?string $label): string
    {
        $label = trim((string) $label);

        if (preg_match('/^(https?:\/\/|urn:[a-z0-9][a-z0-9-]+:)\S+$/i', $label)) {
            return $label;
        }

        $slug = trim((string) preg_replace('/[^a-z0-9]+/', '-', strtolower($label)), '-');

        return 'urn:aurora:identifier:'.($slug ?: 'unspecified');
    }

    public static function date(mixed $value): ?string
    {
        return self::parse($value)?->format('Y-m-d');
    }

    /** R4 requires a timezone whenever a time is present. */
    public static function dateTime(mixed $value): ?string
    {
        if (is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            return $value;
        }

        return self::parse($value)?->format(DateTimeInterface::ATOM);
    }

    /**
     * Drops empty members. Lists are re-indexed so they never encode as objects.
     *
     * @param  array<array-key, mixed>  $value
     * @return array<array-key, mixed>
     */
    public static function withoutEmpty(array $value): array
    {
        $kept = array_filter(
            array_map(fn (mixed $item): mixed => is_array($item) ? self::withoutEmpty($item) : $item, $value),
            fn (mixed $item): bool => $item !== null && $item !== '' && $item !== [],
        );

        return array_is_list($value) ? array_values($kept) : $kept;
    }

    private static function parse(mixed $value): ?CarbonImmutable
    {
        if ($value === null || $value === '') {
            return null;
        }

        try {
            return $value instanceof DateTimeInterface
                ? CarbonImmutable::instance($value)
                : CarbonImmutable::parse((string) $value);
        } catch (Throwable) {
            return null;
        }
    }
}
