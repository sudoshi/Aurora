<?php

use App\Jobs\SyncClinVar;
use App\Models\Clinical\ClinVarSyncLog;
use App\Models\Clinical\ClinVarVariant;
use App\Models\Clinical\GenomicUpload;
use App\Models\User;
use App\Services\Genomics\ClinVarSyncService;
use Database\Seeders\SuperuserSeeder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;

beforeEach(function () {
    config(['queue.default' => 'redis', 'queue.connections.redis.retry_after' => 3660]);
    Http::preventStrayRequests();
    Http::fake();
    Queue::fake();
    app(SuperuserSeeder::class)->run();
    $this->admin = User::where('email', 'admin@acumenus.net')->firstOrFail();
});

it('accepts one queued full refresh and reports progress before any download', function () {
    $this->actingAs($this->admin, 'sanctum')->postJson('/api/genomics/clinvar/sync', ['papu_only' => false])
        ->assertStatus(202)->assertJsonPath('data.sync_status', 'queued');
    $this->getJson('/api/genomics/clinvar/status')->assertOk()->assertJsonPath('data.sync_status', 'queued');
    $this->postJson('/api/genomics/clinvar/sync')->assertConflict();
    Queue::assertPushedOn('genomics', SyncClinVar::class);
    Queue::assertPushed(SyncClinVar::class, 1);
    Http::assertNothingSent();
    $job = Queue::pushed(SyncClinVar::class)->first();
    $service = Mockery::mock(ClinVarSyncService::class);
    $service->shouldReceive('sync')->once()->with(false, 'GRCh38')
        ->andReturnUsing(function () {
            expect(Cache::get(SyncClinVar::STATE))->toBe('running');

            return [];
        });
    $job->handle($service);
    expect(Cache::has(SyncClinVar::STATE.'.pending'))->toBeFalse();
    $job->handle($service);
    Http::assertNothingSent();
});

it('reports a failed run, releases the lease and retains no service exception in public status', function () {
    $this->actingAs($this->admin, 'sanctum')->postJson('/api/genomics/clinvar/sync')->assertStatus(202);
    $service = Mockery::mock(ClinVarSyncService::class);
    $service->shouldReceive('sync')->once()->andThrow(new RuntimeException('example detail'));
    $job = Queue::pushed(SyncClinVar::class)->first();
    expect(fn () => $job->handle($service))->toThrow(RuntimeException::class);
    $this->getJson('/api/genomics/clinvar/status')->assertJsonPath('data.sync_status', 'failed')
        ->assertDontSee('example detail');
    $this->postJson('/api/genomics/clinvar/sync')->assertStatus(202);
    $job->failed();
    $this->getJson('/api/genomics/clinvar/status')->assertJsonPath('data.sync_status', 'queued');
});

it('requires an administrator, an asynchronous worker and a non-synthetic environment', function () {
    $this->actingAs(User::factory()->create(), 'sanctum')->postJson('/api/genomics/clinvar/sync')->assertForbidden();
    $this->actingAs($this->admin, 'sanctum')->postJson('/api/genomics/clinvar/sync', ['papu_only' => true])->assertUnprocessable();
    config(['beta.synthetic' => true]);
    $this->postJson('/api/genomics/clinvar/sync')->assertForbidden();
    $this->getJson('/api/genomics/clinvar/status')->assertJsonPath('data.sync_available', false);
    config(['beta.synthetic' => false, 'queue.default' => 'sync']);
    $this->postJson('/api/genomics/clinvar/sync')->assertStatus(503);
    config(['queue.default' => 'redis', 'queue.connections.redis.retry_after' => 90]);
    $this->postJson('/api/genomics/clinvar/sync')->assertStatus(503);
    Queue::assertNothingPushed();
    Http::assertNothingSent();
});

it('queues on its own worker in a connected synthetic site', function () {
    config(['beta.synthetic' => true, 'beta.clinvar_connected' => true, 'services.clinvar.queue' => 'clinvar']);
    $this->actingAs($this->admin, 'sanctum')->getJson('/api/genomics/clinvar/status')->assertJsonPath('data.sync_available', true);
    $this->postJson('/api/genomics/clinvar/sync')->assertStatus(202);
    Queue::assertPushedOn('clinvar', SyncClinVar::class);
});

it('distinguishes full refreshes from companion files and incomplete builds on both health screens', function () {
    foreach ([['1', false], ['GRCh38', true]] as [$build, $papu]) {
        ClinVarSyncLog::create(['genome_build' => $build, 'papu_only' => $papu, 'status' => 'completed', 'finished_at' => now(), 'error_message' => 'private detail']);
    }
    $this->actingAs($this->admin, 'sanctum')->getJson('/api/genomics/clinvar/status')
        ->assertJsonPath('data.last_sync', null)->assertJsonPath('data.sync_status', null)
        ->assertDontSee('private detail');
    $this->getJson('/api/admin/system-health/clinvar_sync')->assertJsonPath('service.status', 'unknown')
        ->assertJsonPath('metrics.last_sync', null);
    ClinVarSyncLog::create(['genome_build' => 'GRCh38', 'papu_only' => false, 'status' => 'completed', 'finished_at' => now()]);
    $this->getJson('/api/genomics/clinvar/status')->assertJsonPath('data.sync_status', 'completed')
        ->assertJsonPath('data.last_sync_build', 'GRCh38');
    $this->getJson('/api/admin/system-health/clinvar_sync')->assertJsonPath('service.status', 'unknown');
    ClinVarVariant::create(['chromosome' => '1', 'position' => 10, 'reference_allele' => 'C',
        'alternate_allele' => 'T', 'genome_build' => 'GRCh38']);
    $this->getJson('/api/admin/system-health/clinvar_sync')->assertJsonPath('service.status', 'healthy');
});

it('counts, searches and uses only the current GRCh38 release', function () {
    ClinVarSyncLog::create([
        'genome_build' => 'GRCh38', 'papu_only' => false, 'status' => 'completed',
        'finished_at' => now(), 'variants_skipped' => 3, 'variants_retired' => 5,
    ]);
    $upload = GenomicUpload::factory()->create(['uploaded_by' => $this->admin->id, 'genome_build' => 'GRCh38']);
    foreach ([['GRCh37', true], ['GRCh38', false]] as $i => [$build, $current]) {
        ClinVarVariant::create([
            'chromosome' => '1', 'position' => 11 + $i, 'reference_allele' => 'A',
            'alternate_allele' => 'T', 'genome_build' => $build,
            'is_current' => $current, 'is_pathogenic' => true,
        ]);
    }
    $this->actingAs($this->admin, 'sanctum')->getJson('/api/genomics/clinvar/status')
        ->assertOk()->assertJsonPath('data.total_variants', 0)->assertJsonPath('data.pathogenic_count', 0)
        ->assertJsonPath('data.syncs.0.variants_skipped', 3)->assertJsonPath('data.syncs.0.variants_retired', 5);
    $this->getJson('/api/genomics/clinvar/search')->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/admin/system-health/clinvar_sync')->assertJsonPath('service.status', 'unknown')
        ->assertJsonPath('metrics.count', 0);
    $this->postJson("/api/genomics/uploads/{$upload->id}/annotate-clinvar")->assertStatus(503);
    ClinVarVariant::where('genome_build', 'GRCh38')->update(['is_current' => true]);
    $this->getJson('/api/genomics/clinvar/status')->assertJsonPath('data.total_variants', 1)
        ->assertJsonPath('data.pathogenic_count', 1);
    $this->getJson('/api/genomics/clinvar/search')->assertOk()->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.position', 12);
    $this->getJson('/api/admin/system-health/clinvar_sync')->assertJsonPath('service.status', 'healthy')
        ->assertJsonPath('metrics.count', 1);
});

it('finds an entry by protein change, VCV, rs number, disease or gene, and reads no wildcard', function (array $query, int $found) {
    ClinVarVariant::create(['chromosome' => '16', 'position' => 3243407, 'reference_allele' => 'T', 'alternate_allele' => 'C',
        'genome_build' => 'GRCh38', 'gene_symbol' => 'MEFV', 'name' => 'NM_000243.3(MEFV):c.2080A>G (p.Met694Val)', 'variation_id' => '2538',
        'rs_id' => 'rs61752717', 'disease_name' => 'Familial Mediterranean fever']);
    $this->actingAs($this->admin, 'sanctum')->getJson('/api/genomics/clinvar/search?'.http_build_query($query))
        ->assertOk()->assertJsonCount($found, 'data');
})->with([
    [['q' => 'met694val'], 1], [['q' => 'VCV2538'], 1], [['q' => 'vcv000002538.127'], 1], [['q' => 'VCV253'], 0], [['q' => 'rs6175271'], 0], [['q' => 'rs61752717'], 1], [['q' => 'mediterranean', 'gene' => 'mef'], 1],
    [['q' => 'Met%Val'], 0], [['gene' => 'EFV'], 0], [['gene' => 'M_FV'], 0],
]);

it('does not suggest a GRCh38 refresh to annotate a GRCh37 upload', function () {
    $upload = GenomicUpload::factory()->create(['uploaded_by' => $this->admin->id, 'genome_build' => 'GRCh37']);
    ClinVarVariant::create(['chromosome' => '1', 'position' => 10, 'reference_allele' => 'C',
        'alternate_allele' => 'T', 'genome_build' => 'GRCh38']);
    $this->actingAs($this->admin, 'sanctum')->postJson("/api/genomics/uploads/{$upload->id}/annotate-clinvar")
        ->assertStatus(503)->assertJsonPath('message', 'No current GRCh37 ClinVar reference is available for this upload.');
});
