<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\GenomicUpload;
use App\Models\Clinical\GenomicVariant;
use App\Models\User;

require_once __DIR__.'/queryCounts.php';

it('lists genomic variants and uploads with a constant number of queries', function (string $url) {
    $this->actingAs(User::factory()->create(), 'sanctum');
    $add = function (int $count): void {
        foreach (range(1, $count) as $ignored) {
            GenomicVariant::factory()->create(['patient_id' => ClinicalPatient::factory()->create()->id, 'gene' => 'BRAF', 'source_type' => 'upload', 'source_id' => '1']);
            GenomicUpload::factory()->create();
        }
    };
    $add(2);

    expectConstantQueries(fn () => $this->getJson($url)->assertOk(), fn () => $add(8));

    $this->getJson($url)->assertJsonCount(10, 'data');
})->with([
    '/api/genomics/variants', '/api/genomics/variants?gene=braf', '/api/genomics/variants?upload_id=1', '/api/genomics/uploads',
]);
