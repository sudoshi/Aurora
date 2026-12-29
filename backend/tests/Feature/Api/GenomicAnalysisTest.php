<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\GenomicVariant;
use App\Models\User;
use App\Models\UserAuditLog;
use Illuminate\Support\Facades\DB;

function analysisPatient(string $gene, ?string $death = null, ?string $last = '2024-01-11', string $variant = 'test-A'): int
{
    $id = ClinicalPatient::factory()->create(['deceased_at' => $death])->id;
    GenomicVariant::factory()->create([
        'patient_id' => $id, 'gene' => $gene, 'variant' => $variant, 'variant_type' => 'SNV',
        'actionability' => 'Tier II', 'position' => null, 'chromosome' => null, 'allele_frequency' => 0,
    ]);
    if ($last) {
        DB::table('clinical.visits')->insert([
            'patient_id' => $id, 'visit_type' => 'outpatient', 'admission_date' => '2024-01-01', 'discharge_date' => $last,
        ]);
    }

    return $id;
}

function addAnalysisMedication(int $patientId, string $drug, ?string $date): void
{
    DB::table('clinical.medications')->insert(['patient_id' => $patientId, 'drug_name' => $drug, 'start_date' => $date]);
}

it('serves each analysis only to authenticated users', function (string $endpoint) {
    $this->getJson('/api/genomics/'.$endpoint)->assertUnauthorized();
})->with(['analysis/survival', 'analysis/characterization', 'analysis/treatment-matrix', 'tumor-board/1']);

it('groups one event per person, separates no record from a negative test and excludes invalid follow-up', function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
    $a = analysisPatient('TP53', '2024-01-11');
    GenomicVariant::factory()->create(['patient_id' => $a, 'gene' => 'Tp53', 'variant' => 'test-A']);
    analysisPatient('TP53');
    analysisPatient('TP53', null, '2024-01-21', 'test-B');
    analysisPatient('KRAS', '2024-01-04');
    analysisPatient('TP53', '2023-01-01');
    analysisPatient('TP53', null, null);
    $this->getJson('/api/genomics/analysis/survival?gene=tp53&hgvs=test-A')->assertOk()
        ->assertJsonPath('data.gene', 'TP53')
        ->assertJsonPath('data.n_mutated', 2)
        ->assertJsonPath('data.n_wildtype', 2)
        ->assertJsonPath('data.mutated', [['t' => 10, 'e' => 1], ['t' => 10, 'e' => 0]])
        ->assertJsonPath('data.wildtype', [['t' => 3, 'e' => 1], ['t' => 20, 'e' => 0]])
        ->assertJsonPath('data.comparator', 'no_matching_variant_record')
        ->assertJsonMissingPath('data.mutated.0.patient_id');
    expect(UserAuditLog::where('action', 'phi.access')->where('feature', 'genomics')->count())->toBe(1);
});

it('counts exposures once and excludes undated medications and deaths before first exposure', function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
    $a = analysisPatient('TP53', '2024-01-03');
    $b = analysisPatient('tp53');
    $c = analysisPatient('TP53', '2024-01-01');
    foreach ([$a, $b, $c] as $id) {
        addAnalysisMedication($id, 'Example', '2024-01-02');
        addAnalysisMedication($id, 'Example', '2024-01-04');
        addAnalysisMedication($id, 'Unknown', null);
    }
    $this->getJson('/api/genomics/analysis/treatment-matrix?genes[]=Tp53&genes[]=TP53')->assertOk()
        ->assertJsonPath('data', [['gene' => 'TP53', 'drug' => 'Example', 'n' => 2, 'event_rate' => 0.5]]);
});

it('reports patient frequencies, variant counts and no invented mutation burden', function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
    $a = analysisPatient('TP53');
    GenomicVariant::factory()->create(['patient_id' => $a, 'gene' => 'Tp53', 'variant_type' => 'SNV']);
    analysisPatient('UNKNOWN');
    $this->getJson('/api/genomics/analysis/characterization')->assertOk()
        ->assertJsonPath('data.total_variants', 3)
        ->assertJsonPath('data.top_genes', [['gene' => 'TP53', 'n' => 1, 'pct' => 50]])
        ->assertJsonPath('data.variant_type_dist.SNV', 3)
        ->assertJsonPath('data.tmb_distribution', []);
});

it('excludes the index person from the tumor board and handles tied events before censoring', function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
    $a = analysisPatient('TP53');
    addAnalysisMedication($a, 'Index only', '2024-01-01');
    $b = analysisPatient('TP53', '2024-01-11');
    addAnalysisMedication($b, 'Example', '2024-01-01');
    addAnalysisMedication($b, 'Example', '2024-01-02');
    analysisPatient('tp53');
    analysisPatient('OTHER');
    $this->getJson('/api/genomics/tumor-board/'.$a)->assertOk()
        ->assertJsonPath('data.person_id', $a)
        ->assertJsonPath('data.actionable_genes', ['TP53'])
        ->assertJsonPath('data.variants.0.allele_frequency', 0)
        ->assertJsonPath('data.variants.0.chromosome', null)
        ->assertJsonPath('data.variants.0.variant', 'test-A')
        ->assertJsonPath('data.variants.0.clinvar_id', null)
        ->assertJsonMissingPath('data.variants.0.patient_id')
        ->assertJsonPath('data.similar_patients', [['gene' => 'TP53', 'n_similar' => 2, 'median_survival_days' => 10, 'event_rate' => 0.5]])
        ->assertJsonPath('data.drug_patterns', [['drug' => 'Example', 'n' => 1, 'pct' => 50]]);
});

it('reports an unreached median and an empty panel without manufacturing observations', function () {
    $this->actingAs(User::factory()->create(), 'sanctum');
    $a = analysisPatient('TP53');
    analysisPatient('TP53');
    analysisPatient('TP53');
    $this->getJson('/api/genomics/tumor-board/'.$a)->assertOk()
        ->assertJsonPath('data.similar_patients.0.median_survival_days', null);
    $empty = ClinicalPatient::factory()->create();
    $this->getJson('/api/genomics/tumor-board/'.$empty->id)->assertOk()
        ->assertJsonPath('data.variants', [])->assertJsonPath('data.drug_patterns', [])->assertJsonPath('data.similar_patients', []);
    $this->getJson('/api/genomics/tumor-board/999999999')->assertNotFound();
});

it('validates analysis parameters before querying clinical rows', function (string $query) {
    $this->actingAs(User::factory()->create(), 'sanctum')->getJson('/api/genomics/analysis/'.$query)->assertUnprocessable();
})->with(['survival', 'survival?gene=%25', 'survival?gene=UNKNOWN', 'survival?gene=TP53&hgvs[]=example', 'treatment-matrix?genes=TP53', 'treatment-matrix?genes[]=%25']);
