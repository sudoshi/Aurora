<?php

/**
 * Seed one synthetic instance: seed.php a|b, or seed.php withdraw.
 *
 * Fingerprint vectors are written directly, so the AI encoder is not exercised.
 * Every "CANARY" value is an identifier or free text that must never be exported.
 */

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\Condition;
use App\Models\Clinical\GenomicVariant;
use App\Models\Clinical\PatientFingerprint;
use App\Models\Clinical\PatientIdentifier;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;

require '/var/www/html/vendor/autoload.php';
$app = require '/var/www/html/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

if (config('database.connections.pgsql.database') !== 'aurora_smoke') {
    fwrite(STDERR, "Refusing to seed: not the smoke database.\n");
    exit(1);
}

$mode = $argv[1] ?? '';

if ($mode === 'withdraw') {
    // Leaves 6 of instance a's 12 similar patients.
    $ids = ClinicalPatient::where('mrn', 'like', 'CANARY-MRN-A-SIMILAR-%')->orderBy('id')->limit(6)->pluck('id');
    echo ClinicalPatient::whereIn('id', $ids)->delete()." patients withdrawn\n";
    exit(0);
}

$groups = match ($mode) {
    // The unapproved group would raise a's answer from 10 to 20 if it leaked in.
    'a' => [['SIMILAR', 12, 0, 'C43.9', 'BRAF', 'synthetic'],
        ['UNRELATED', 20, 1, 'J45.909', 'CFTR', 'synthetic'],
        ['UNAPPROVED', 10, 0, 'C43.9', 'BRAF', 'tcia']],
    'b' => [['SIMILAR', 3, 0, 'C34.90', 'EGFR', 'synthetic'],
        ['UNRELATED', 20, 1, 'E11.9', 'HNF1A', 'synthetic']],
    default => exit(1),
};

// Ten-digit ids, so that a leaked id is recognizable in any message.
DB::statement('ALTER SEQUENCE clinical.patients_id_seq RESTART WITH '.($mode === 'a' ? 7100000001 : 7200000001));

$letter = strtoupper($mode);
foreach ($groups as [$group, $count, $axis, $code, $gene, $source]) {
    $vector = array_fill(0, 256, 0);
    $vector[$axis] = 1;
    foreach (range(1, $count) as $i) {
        $key = "{$letter}-{$group}-{$i}";
        $patient = ClinicalPatient::create([
            'mrn' => "CANARY-MRN-{$key}",
            'first_name' => "CANARY-FIRST-{$key}",
            'last_name' => "CANARY-LAST-{$key}",
            'date_of_birth' => now()->subYears(55)->subMonths(3),
            'source_type' => $source,
        ]);
        PatientIdentifier::create([
            'patient_id' => $patient->id,
            'identifier_type' => 'synthetic',
            'identifier_value' => "CANARY-ID-{$key}",
        ]);
        Condition::create([
            'patient_id' => $patient->id,
            'concept_name' => "CANARY-TEXT-{$key}",
            'vocabulary' => 'ICD10CM',
            'concept_code' => $code,
        ]);
        GenomicVariant::create([
            'patient_id' => $patient->id, 'gene' => $gene, 'variant' => "CANARY-VARIANT-{$key}",
        ]);
        PatientFingerprint::create([
            'patient_id' => $patient->id, 'clinical_available' => true, 'encoder_version' => 'smoke',
        ]);
        DB::update(
            'UPDATE clinical.patient_fingerprints SET clinical_vector = ?::vector WHERE patient_id = ?',
            ['['.implode(',', $vector).']', $patient->id],
        );
    }
}
echo ClinicalPatient::count()." patients seeded\n";
