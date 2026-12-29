<?php

/** One synthetic user, patient and registered study. Prints what the browser needs to sign in. */

use App\Models\Clinical\ClinicalPatient;
use App\Models\Clinical\ImagingStudy;
use App\Models\User;
use Illuminate\Contracts\Console\Kernel;

require '/var/www/html/vendor/autoload.php';
$app = require '/var/www/html/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

if (config('database.connections.pgsql.database') !== 'aurora_test') {
    fwrite(STDERR, "Refusing to seed: not the test database.\n");
    exit(1);
}

$patient = ClinicalPatient::create([
    'mrn' => 'SYNTHETIC-OHIF-1', 'first_name' => 'Synthetic', 'last_name' => 'Viewer', 'date_of_birth' => '1970-01-01',
]);
$study = ImagingStudy::create([
    'patient_id' => $patient->id, 'study_uid' => getenv('KNOWN'), 'modality' => 'CT', 'source_type' => 'orthanc',
]);
$user = User::create([
    'name' => 'Synthetic Viewer', 'email' => 'viewer@example.org', 'password' => bin2hex(random_bytes(16)),
    'is_active' => true, 'must_change_password' => false,
]);
echo json_encode(['study' => $study->id, 'token' => $user->createToken('auth-token')->plainTextToken]);
