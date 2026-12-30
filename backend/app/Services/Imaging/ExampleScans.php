<?php

namespace App\Services\Imaging;

use RuntimeException;

/**
 * Public, de-identified scans that stand in for images of synthetic studies.
 *
 * Every scan is of a different person than the synthetic patient, so callers
 * must label it. The same list limits what the imaging gateway will serve
 * (docker/beta/pacs.Dockerfile).
 */
class ExampleScans
{
    /** @var array<string, array<string, mixed>>|null keyed by the synthetic study's UID */
    private ?array $byStudy = null;

    /** Example scans exist only on a synthetic site with a connected viewer. */
    public function enabled(): bool
    {
        return (bool) config('beta.synthetic') && (bool) config('imaging_viewer.enabled');
    }

    /** @return array{study_instance_uid: string, shows: string, collection: string, source_url: string, license: string, license_url: string}|null */
    public function forStudy(string $studyUid): ?array
    {
        $scan = $this->enabled() ? ($this->all()[$studyUid] ?? null) : null;

        return $scan === null ? null : [
            'study_instance_uid' => $scan['scan'],
            'shows' => $scan['shows'],
            'collection' => $scan['collection'],
            'source_url' => $scan['source'],
            'license' => $scan['license'],
            'license_url' => $scan['license_url'],
        ];
    }

    public function contains(string $scanUid): bool
    {
        return $this->enabled() && in_array($scanUid, array_column($this->all(), 'scan'), true);
    }

    /** @return array<string, array<string, mixed>> */
    private function all(): array
    {
        if ($this->byStudy === null) {
            $path = resource_path('imaging/example-scans.json');
            $json = file_get_contents($path);
            if ($json === false) {
                throw new RuntimeException("Unable to read {$path}.");
            }
            $this->byStudy = array_column(json_decode($json, true, 16, JSON_THROW_ON_ERROR), null, 'illustrates');
        }

        return $this->byStudy;
    }
}
