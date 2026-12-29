<?php

use App\Models\Clinical\ClinicalNote;
use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\Condition;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\ImagingStudy;
use App\Models\Clinical\Measurement;
use App\Models\Clinical\Visit;
use App\Models\User;

require_once __DIR__.'/queryCounts.php';

beforeEach(function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
});

function addTimeline(ClinicalPatient $patient, int $count): void
{
    foreach (range(1, $count) as $i) {
        $visit = Visit::create(['patient_id' => $patient->id, 'visit_type' => 'outpatient', 'admission_date' => now()->subDays($i)]);
        ClinicalNote::create(['patient_id' => $patient->id, 'visit_id' => $visit->id, 'note_type' => 'progress', 'content' => 'Synthetic note', 'authored_at' => now()]);
        Condition::create(['patient_id' => $patient->id, 'concept_name' => "Synthetic condition {$i}"]);
        Measurement::create(['patient_id' => $patient->id, 'measurement_name' => 'Creatinine', 'value_numeric' => 1, 'measured_at' => now()]);
        GenomicVariant::factory()->create(['patient_id' => $patient->id]);
        ImagingStudy::create(['patient_id' => $patient->id, 'study_uid' => uniqid('1.2.', true), 'modality' => 'CT', 'study_date' => now()]);
    }
}

it('loads a patient timeline with a constant number of queries', function () {
    $patient = ClinicalPatient::factory()->create();
    addTimeline($patient, 2);

    expectConstantQueries(
        fn () => $this->getJson("/api/patients/{$patient->id}/profile")->assertOk(),
        fn () => addTimeline($patient, 8),
    );

    // The profile returns notes once, paginated; it must not also load every visit's notes.
    $queries = queriesFor(fn () => $this->getJson("/api/patients/{$patient->id}/profile"));
    expect(array_filter($queries, fn (string $sql): bool => str_contains($sql, '"visit_id" in')))->toBeEmpty();

    $this->getJson("/api/patients/{$patient->id}/profile")
        ->assertJsonCount(10, 'data.visits')->assertJsonCount(10, 'data.imaging')->assertJsonCount(10, 'data.notes.data');
});

it('lists and searches patients with a constant number of queries', function (string $url) {
    $add = fn (int $count) => ClinicalPatient::factory()->count($count)->create(['last_name' => 'Syntheticname'])
        ->each(fn (ClinicalPatient $patient) => Condition::create(['patient_id' => $patient->id, 'concept_name' => 'Renal cell carcinoma']));
    $add(2);

    expectConstantQueries(fn () => $this->getJson($url)->assertOk(), fn () => $add(8));

    $response = $this->getJson($url)->assertJsonFragment(['category' => 'oncology']);
    expect($response->content())->not->toContain('Renal cell carcinoma');
})->with(['roster' => '/api/patients', 'search' => '/api/patients/search?q=Syntheticname']);
