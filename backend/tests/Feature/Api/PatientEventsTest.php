<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\Condition;
use App\Models\Clinical\Measurement;
use App\Models\Clinical\Medication;
use App\Models\Clinical\Observation;
use App\Models\Clinical\Procedure;
use App\Models\Clinical\Visit;
use App\Models\User;
use App\Services\PatientEventService;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;

const EVENT_DOMAINS = ['condition', 'medication', 'procedure', 'measurement', 'observation', 'visit'];

/** Seven events per domain: shared dates, different times on one day, and two without a date. */
function addEvents(ClinicalPatient $patient): void
{
    $dates = ['2026-01-02', null, '2026-01-01', '2026-01-02', '2025-06-30', null, '2026-01-02'];
    foreach ($dates as $i => $day) {
        $at = $day === null ? null : "{$day} 0{$i}:30:00";
        $id = ['patient_id' => $patient->id];
        Condition::create($id + ['concept_name' => "Condition {$i}", 'concept_code' => "C{$i}", 'status' => 'active', 'onset_date' => $day, 'resolution_date' => $day]);
        Medication::create($id + ['drug_name' => "Drug {$i}", 'status' => 'active', 'start_date' => $day]);
        Procedure::create($id + ['procedure_name' => "Procedure {$i}", 'performed_date' => $day]);
        Measurement::create($id + ['measurement_name' => 'CEA', 'value_numeric' => [3.5, -2, 100, 0.000001, 0, 12.25, null][$i], 'unit' => 'ng/mL', 'measured_at' => $i % 2 ? $at : ($day === null ? null : "{$day} 12:00:00")]);
        Observation::create($id + ['observation_name' => 'ECOG', 'value_text' => $i % 2 ? "text, \"{$i}\"\nline" : null, 'value_numeric' => $i, 'observed_at' => $at]);
        Visit::create($id + ['visit_type' => 'outpatient', 'admission_date' => $at, 'discharge_date' => $at]);
    }
}

/** @return list<list<string>> */
function csvRows(TestResponse $response): array
{
    $stream = fopen('php://memory', 'w+b');
    fwrite($stream, $response->assertOk()->streamedContent());
    rewind($stream);
    $rows = [];
    while (($row = fgetcsv($stream, escape: '')) !== false) {
        $rows[] = $row;
    }

    return $rows;
}

beforeEach(function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
    $this->patient = ClinicalPatient::factory()->create();
    addEvents($this->patient);
    addEvents(ClinicalPatient::factory()->create());
    $this->url = "/api/patients/{$this->patient->id}";
    $this->section = fn (string $domain): array => $this->getJson("{$this->url}/profile")->json('data.'.PatientEventService::SECTIONS[$domain]);
    $this->walk = function (string $domain, int $limit): array {
        $events = [];
        $cursor = null;
        do {
            $page = $this->getJson("{$this->url}/events?domain={$domain}&limit={$limit}".($cursor ? '&cursor='.urlencode($cursor) : ''))->assertOk();
            expect(count($page->json('data')))->toBeLessThanOrEqual($limit)
                ->and($page->json('meta.total'))->toBe(7)
                ->and($page->json('meta.has_more'))->toBe($page->json('meta.next_cursor') !== null);
            $events = [...$events, ...$page->json('data')];
            $cursor = $page->json('meta.next_cursor');
        } while ($cursor !== null);

        return $events;
    };
});

it('pages through every event once, in a stable order', function (string $domain) {
    $complete = ($this->section)($domain);
    // Newest first, undated last, then the highest id.
    usort($complete, fn (array $a, array $b): int => [$b['start_date'] !== null, $b['start_date'], $b['id']] <=> [$a['start_date'] !== null, $a['start_date'], $a['id']]);

    foreach ([1, 2, 3, 6, 7, 500] as $limit) {
        expect(($this->walk)($domain, $limit))->toBe($complete);
    }
})->with(EVENT_DOMAINS);

it('does not repeat or skip events when newer ones arrive between pages', function () {
    $before = array_column(($this->walk)('measurement', 500), 'id');
    $first = $this->getJson("{$this->url}/events?domain=measurement&limit=3");
    Measurement::create(['patient_id' => $this->patient->id, 'measurement_name' => 'New', 'measured_at' => '2026-02-01']);

    $second = $this->getJson("{$this->url}/events?domain=measurement&limit=500&cursor=".urlencode($first->json('meta.next_cursor')))->assertOk();

    expect([...array_column($first->json('data'), 'id'), ...array_column($second->json('data'), 'id')])->toBe($before);
});

it('uses 300 events per page by default', function () {
    DB::table('clinical.measurements')->insert(array_fill(0, 300, ['patient_id' => $this->patient->id, 'measurement_name' => 'Synthetic', 'measured_at' => '2026-03-01']));

    $this->getJson("{$this->url}/events?domain=measurement")->assertOk()->assertJsonCount(300, 'data')
        ->assertJsonPath('meta.total', 307)->assertJsonPath('meta.has_more', true);
});

it('returns an empty page for a patient without events', function () {
    $empty = ClinicalPatient::factory()->create();

    expect($this->getJson("/api/patients/{$empty->id}/events?domain=visit")->assertOk()->json())->toMatchArray([
        'data' => [], 'meta' => ['total' => 0, 'has_more' => false, 'next_cursor' => null],
    ]);
});

it('accepts a cursor only for the patient and domain it was issued for', function () {
    $cursor = $this->getJson("{$this->url}/events?domain=measurement&limit=1")->json('meta.next_cursor');
    $other = ClinicalPatient::factory()->create();

    // The cursor carries a clinical date and must not reveal it.
    expect(base64_decode($cursor))->not->toContain('2026');
    foreach ([
        "/api/patients/{$other->id}/events?domain=measurement&cursor=".urlencode($cursor),
        "{$this->url}/events?domain=visit&cursor=".urlencode($cursor),
        "{$this->url}/events?domain=measurement&cursor=invalid",
        "{$this->url}/events?domain=measurement&cursor=".urlencode(encrypt('other')),
        "{$this->url}/events?domain=measurement&cursor=",
    ] as $url) {
        $this->getJson($url)->assertUnprocessable()->assertJsonValidationErrors('cursor');
    }
});

it('rejects invalid parameters', function (string $path, string $field) {
    $this->getJson($this->url.$path)->assertUnprocessable()->assertJsonValidationErrors($field);
})->with([
    ['/events', 'domain'],
    ['/events?domain=all', 'domain'],
    ['/events?domain=measurements', 'domain'],
    ['/events?domain=visit&limit=0', 'limit'],
    ['/events?domain=visit&limit=501', 'limit'],
    ['/events.csv?domain=notes', 'domain'],
    ['/events.csv?domain=', 'domain'],
    ['/profile?event_limit=10', 'event_limit'],
    ['/profile?event_limit=10&records_only=0', 'event_limit'],
    ['/profile?event_limit=0&records_only=1', 'event_limit'],
    ['/profile?event_limit=501&records_only=1', 'event_limit'],
]);

it('requires sign-in and an existing patient', function (string $path) {
    $this->getJson("/api/patients/999999{$path}")->assertNotFound();
    app('auth')->forgetGuards();
    $this->getJson($this->url.$path)->assertUnauthorized();
})->with(['/events?domain=visit', '/events.csv']);

it('starts the profile with the first page of each requested event section', function (string $adapter) {
    config(['clinical.adapter' => $adapter]);

    $profile = $this->getJson("{$this->url}/profile?records_only=1&sections=imaging,visits,measurements&event_limit=3")->assertOk()->json('data');

    expect(array_keys($profile))->toBe(['patient', 'measurements', 'visits', 'imaging', 'event_pages'])
        ->and(array_keys($profile['event_pages']))->toBe(['measurement', 'visit']);
    foreach (['measurement' => 'measurements', 'visit' => 'visits'] as $domain => $section) {
        $page = $this->getJson("{$this->url}/events?domain={$domain}&limit=3");
        $rest = $this->getJson("{$this->url}/events?domain={$domain}&cursor=".urlencode($profile['event_pages'][$domain]['next_cursor']));
        expect($profile[$section])->toBe($page->json('data'))
            ->and($profile['event_pages'][$domain])->toMatchArray(['total' => 7, 'has_more' => true])
            ->and([...$profile[$section], ...$rest->json('data')])->toBe(($this->walk)($domain, 500));
    }
})->with(['manual', 'fhir', 'omop']);

it('pages the events of a profile without a section list and keeps the other sections', function () {
    $complete = $this->getJson("{$this->url}/profile")->json('data');
    $paged = $this->getJson("{$this->url}/profile?records_only=1&event_limit=500")->assertOk();

    expect(array_keys($paged->json('data')))->toBe([...array_keys($complete), 'event_pages'])
        ->and(array_keys($paged->json('data.event_pages')))->toBe(EVENT_DOMAINS)
        ->and($paged->json('data.event_pages.visit'))->toBe(['total' => 7, 'has_more' => false, 'next_cursor' => null])
        ->and($complete)->not->toHaveKey('event_pages');
    // No event section requested: an empty object, not a list.
    expect($this->getJson("{$this->url}/profile?records_only=1&sections=imaging&event_limit=5")->content())->toContain('"event_pages":{}');
});

it('exports the same values as the profile, for one domain or all', function () {
    $expected = fn (array $e): array => [
        $e['domain'], $e['concept_code'] ?? '', $e['concept_name'], $e['start_date'] ?? '', $e['end_date'] ?? '',
        $e['value_as_string'] ?? (isset($e['value_numeric']) ? rtrim(rtrim(sprintf('%.6F', $e['value_numeric']), '0'), '.') : ''),
        $e['unit'] ?? '',
    ];
    $all = [];
    foreach (EVENT_DOMAINS as $domain) {
        $rows = array_map($expected, ($this->walk)($domain, 500));
        $csv = $this->get("{$this->url}/events.csv?domain={$domain}");
        expect(csvRows($csv))->toBe([PatientEventService::CSV_HEADER, ...$rows]);
        $csv->assertHeader('Content-Type', 'text/csv; charset=UTF-8')
            ->assertDownload("patient-{$this->patient->id}-{$domain}.csv");
        $all = [...$all, ...$rows];
    }
    // Across domains: newest first, undated last. Equal dates keep the domain order.
    usort($all, fn (array $a, array $b): int => $b[3] <=> $a[3]);

    expect(csvRows($this->get("{$this->url}/events.csv")))->toBe([PatientEventService::CSV_HEADER, ...$all])
        ->and(csvRows($this->get("{$this->url}/events.csv?domain=all")))->toHaveCount(43);
});

it('keeps spreadsheets from running exported text as a formula', function (string $text, string $cell) {
    $patient = ClinicalPatient::factory()->create();
    Measurement::create(['patient_id' => $patient->id, 'measurement_name' => $text, 'concept_code' => $text, 'value_text' => $text, 'unit' => $text, 'measured_at' => '2026-01-01']);

    expect(csvRows($this->get("/api/patients/{$patient->id}/events.csv"))[1])
        ->toBe(['measurement', $cell, $cell, '2026-01-01T00:00:00.000000Z', '', $cell, $cell]);
})->with([
    ['=1+1', "'=1+1"], ['+SUM(A1)', "'+SUM(A1)"], ['-A1', "'-A1"], ['@SUM', "'@SUM"], [' =1+1', "' =1+1"],
    ["\t=1", "'\t=1"], ['＝1+1', "'＝1+1"], ['-3.5', '-3.5'], ['<0.5', '<0.5'], ['a "quoted", b', 'a "quoted", b'], ['back\\"slash', 'back\\"slash'],
]);

it('reports a failed export as an error instead of a short file', function () {
    DB::statement('ALTER TABLE clinical.visits RENAME TO visits_missing');
    try {
        $this->get("{$this->url}/events.csv")->assertServerError();
    } finally {
        DB::statement('ALTER TABLE clinical.visits_missing RENAME TO visits');
    }
});
