<?php

use App\Models\CaseTeamMember;
use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\ConditionEra;
use App\Models\Clinical\DrugEra;
use App\Models\Clinical\GeneDrugInteraction;
use App\Models\Clinical\GenomicCriteria;
use App\Models\Clinical\GenomicVariant;
use App\Models\ClinicalCase;
use App\Models\Decision;
use App\Models\PatientFlag;
use App\Models\User;
use App\Services\Adapters\ManualAdapter;
use App\Services\RadiogenomicsService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Spatie\Permission\Models\Role;

beforeEach(function () {
    $this->owner = User::factory()->create();
    $this->member = User::factory()->create();
    $this->patient = ClinicalPatient::factory()->create();
    $this->case = ClinicalCase::factory()->create(['created_by' => $this->owner->id, 'patient_id' => $this->patient->id]);
    CaseTeamMember::create(['case_id' => $this->case->id, 'user_id' => $this->member->id, 'role' => 'reviewer', 'invited_at' => now()]);
});

it('returns condition and drug eras in the profile', function () {
    ConditionEra::create(['patient_id' => $this->patient->id, 'concept_name' => 'Heart failure', 'era_start' => '2025-01-01', 'occurrence_count' => 4]);
    DrugEra::create(['patient_id' => $this->patient->id, 'drug_name' => 'Furosemide', 'era_start' => '2025-02-01', 'era_end' => '2025-06-01', 'gap_days' => 3]);

    $profile = (new ManualAdapter)->getFullProfile((string) $this->patient->id, ['condition_eras', 'drug_eras']);

    expect($profile['condition_eras'][0])->toMatchArray([
        'condition_name' => 'Heart failure', 'start_date' => '2025-01-01', 'end_date' => null, 'occurrence_count' => 4,
    ])->and($profile['drug_eras'][0])->toMatchArray([
        'drug_name' => 'Furosemide', 'start_date' => '2025-02-01', 'end_date' => '2025-06-01', 'gap_days' => 3,
    ]);
});

it('locks an approved or rejected decision', function (string $status) {
    $decision = Decision::create([
        'case_id' => $this->case->id, 'patient_id' => $this->patient->id, 'proposed_by' => $this->owner->id,
        'decision_type' => 'referral', 'recommendation' => 'Original', 'status' => 'proposed',
    ]);
    $this->actingAs($this->owner, 'sanctum');
    $this->postJson("/api/decisions/{$decision->id}/finalize", ['status' => $status])->assertOk();

    $this->patchJson("/api/decisions/{$decision->id}", ['recommendation' => 'Changed'])->assertStatus(409);
    $this->postJson("/api/decisions/{$decision->id}/vote", ['vote' => 'agree'])->assertStatus(409);
    $this->postJson("/api/decisions/{$decision->id}/finalize", ['status' => 'deferred'])->assertStatus(409);
    expect($decision->fresh())->recommendation->toBe('Original')->status->toBe($status)
        ->and($decision->votes()->count())->toBe(0);
})->with(['approved', 'rejected']);

it('lets a deferred decision return to the board', function () {
    $decision = Decision::create([
        'case_id' => $this->case->id, 'patient_id' => $this->patient->id, 'proposed_by' => $this->owner->id,
        'decision_type' => 'referral', 'recommendation' => 'Original', 'status' => 'deferred',
    ]);
    $this->actingAs($this->owner, 'sanctum');
    $this->postJson("/api/decisions/{$decision->id}/vote", ['vote' => 'agree'])->assertOk();
    $this->postJson("/api/decisions/{$decision->id}/finalize", ['status' => 'approved'])->assertOk();
});

it('downloads case documents as attachments for the team only', function () {
    Storage::fake('local');
    $id = $this->actingAs($this->owner, 'sanctum')->post("/api/cases/{$this->case->id}/documents", [
        'file' => UploadedFile::fake()->createWithContent('report.html', '<script>1</script>'),
        'document_type' => 'pathology_report',
    ], ['Accept' => 'application/json'])->assertCreated()->json('data.id');

    $response = $this->actingAs($this->member, 'sanctum')->get("/api/documents/{$id}/download")->assertOk();
    expect($response->headers->get('Content-Disposition'))->toContain('attachment')->toContain('report.html')
        ->and($response->headers->get('X-Content-Type-Options'))->toBe('nosniff');

    $this->actingAs(User::factory()->create(), 'sanctum')->getJson("/api/documents/{$id}/download")->assertForbidden();
});

it('lets only the uploader or case owner delete a document', function () {
    Storage::fake('local');
    $upload = fn (User $user) => $this->actingAs($user, 'sanctum')->post("/api/cases/{$this->case->id}/documents", [
        'file' => UploadedFile::fake()->create('scan.pdf', 5), 'document_type' => 'other',
    ], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
    $byOwner = $upload($this->owner);
    $byMember = $upload($this->member);

    $this->actingAs($this->member, 'sanctum')->deleteJson("/api/documents/{$byOwner}")->assertForbidden();
    $this->deleteJson("/api/documents/{$byMember}")->assertOk();
    $this->actingAs($this->owner, 'sanctum')->deleteJson("/api/documents/{$byOwner}")->assertOk();
});

it('lets a super-admin delete a flag that someone else raised', function () {
    $flag = PatientFlag::create([
        'patient_id' => $this->patient->id, 'flagged_by' => $this->owner->id, 'domain' => 'general',
        'record_ref' => 'general:1', 'severity' => 'attention', 'title' => 'Check',
    ]);
    $this->actingAs($this->member, 'sanctum')->deleteJson("/api/flags/{$flag->id}")->assertForbidden();

    $admin = User::factory()->create();
    $admin->assignRole(Role::findOrCreate('super-admin', 'sanctum'));
    $this->actingAs($admin, 'sanctum')->deleteJson("/api/flags/{$flag->id}")->assertOk();
});

it('does not let an observer finalize a decision', function () {
    $observer = User::factory()->create();
    CaseTeamMember::create(['case_id' => $this->case->id, 'user_id' => $observer->id, 'role' => 'observer', 'invited_at' => now()]);
    $decision = Decision::create([
        'case_id' => $this->case->id, 'patient_id' => $this->patient->id, 'proposed_by' => $this->owner->id,
        'decision_type' => 'referral', 'recommendation' => 'Original', 'status' => 'proposed',
    ]);

    $this->actingAs($observer, 'sanctum')->postJson("/api/decisions/{$decision->id}/finalize", ['status' => 'approved'])->assertForbidden();
    $this->actingAs($this->member, 'sanctum')->postJson("/api/decisions/{$decision->id}/finalize", ['status' => 'approved'])->assertOk();
});

it('shows a case comment in the patient record with the record it is about', function () {
    $this->actingAs($this->member, 'sanctum');
    $this->postJson("/api/cases/{$this->case->id}/discussions", ['content' => 'Trend is rising', 'domain' => 'measurement', 'record_ref' => 'measurement:7'])->assertCreated();
    $this->postJson("/api/cases/{$this->case->id}/discussions", ['content' => 'Bad reference', 'record_ref' => 'measurement'])->assertUnprocessable();

    $this->getJson("/api/patients/{$this->patient->id}/collaboration")->assertOk()
        ->assertJsonCount(1, 'data.discussions')
        ->assertJsonPath('data.discussions.0.record_ref', 'measurement:7');
});

it('applies a drug interaction only to variants its pattern covers', function () {
    $common = ['patient_id' => $this->patient->id, 'gene' => 'EGFR'];
    $covered = GenomicVariant::factory()->create([...$common, 'variant' => 'p.L858R', 'clinical_significance' => 'Likely Pathogenic']);
    $benign = GenomicVariant::factory()->create([...$common, 'variant' => 'p.Q787Q', 'clinical_significance' => 'Benign']);
    foreach (['L858R' => 'Osimertinib', '*' => 'Afatinib', 'T790M' => 'Erlotinib'] as $pattern => $drug) {
        GeneDrugInteraction::factory()->create(['gene' => 'EGFR', 'variant_pattern' => $pattern, 'drug' => $drug, 'relationship' => 'sensitive']);
    }

    $panel = app(RadiogenomicsService::class)->getPatientPanel($this->patient->id);

    expect(collect($panel['correlations'])->where('variant_id', $covered->id)->pluck('drug_name')->sort()->values()->all())->toBe(['Afatinib', 'Osimertinib'])
        ->and(collect($panel['correlations'])->where('variant_id', $benign->id))->toBeEmpty()
        ->and($panel['variants']['pathogenic_count'])->toBe(1)
        ->and($panel['demographics']['gender'])->toBe($this->patient->sex);
});

it('keeps saved criteria private until shared and lets only the author change them', function (string $area) {
    $payload = ['name' => 'High TMB', 'criteria_type' => 'tmb', 'criteria_definition' => ['min' => 10], 'description' => 'Draft'];
    $this->actingAs($this->owner, 'sanctum');
    $private = $this->postJson("/api/{$area}/criteria", $payload)->assertCreated()->json('data.id');
    $shared = $this->postJson("/api/{$area}/criteria", [...$payload, 'is_shared' => true])->assertCreated()->json('data.id');

    $this->actingAs($this->member, 'sanctum');
    $listed = collect($this->getJson("/api/{$area}/criteria")->assertOk()->json('data'))->pluck('id');
    expect($listed)->toContain($shared)->not->toContain($private);
    $this->deleteJson("/api/{$area}/criteria/{$private}")->assertNotFound();
    $this->deleteJson("/api/{$area}/criteria/{$shared}")->assertForbidden();

    $this->actingAs($this->owner, 'sanctum');
    $this->deleteJson("/api/{$area}/criteria/{$private}")->assertOk();
})->with(['genomics', 'imaging']);

it('lets an author clear a criterion description but not a teammate', function () {
    $criterion = GenomicCriteria::create(['name' => 'BRCA', 'criteria_type' => 'gene_mutation', 'criteria_definition' => ['gene' => 'BRCA1'], 'description' => 'Old', 'is_shared' => true, 'created_by' => $this->owner->id]);

    $this->actingAs($this->member, 'sanctum')->putJson("/api/genomics/criteria/{$criterion->id}", ['name' => 'X'])->assertForbidden();
    $this->actingAs($this->owner, 'sanctum')->putJson("/api/genomics/criteria/{$criterion->id}", ['description' => null])->assertOk();
    expect($criterion->fresh())->description->toBeNull()->name->toBe('BRCA');
});
