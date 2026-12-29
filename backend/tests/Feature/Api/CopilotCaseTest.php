<?php

use App\Models\Clinical\ClinicalPatient;
use App\Models\ClinicalCase;
use App\Models\User;
use Illuminate\Support\Facades\Http;

it('checks case access before requesting a summary or draft and sends the case patient', function () {
    $owner = User::factory()->create();
    $case = ClinicalCase::factory()->create([
        'patient_id' => ClinicalPatient::factory()->create()->id,
        'created_by' => $owner->id,
    ]);
    config(['services.ai.base_url' => 'http://ai.test']);
    Http::fake(['http://ai.test/*' => Http::response(['reply' => 'Test'])]);
    $this->actingAs(User::factory()->create(), 'sanctum');
    foreach (['copilot/summarize', 'copilot/case-brief', 'abby/draft-decision'] as $path) {
        $this->postJson('/api/ai/'.$path, ['case_id' => $case->id])->assertForbidden();
    }
    Http::assertNothingSent();
    $this->actingAs($owner, 'sanctum')
        ->postJson('/api/ai/abby/draft-decision', ['case_id' => $case->id, 'patient_id' => -1])->assertOk();
    Http::assertSent(fn ($request) => $request['patient_id'] === $case->patient_id);
});
