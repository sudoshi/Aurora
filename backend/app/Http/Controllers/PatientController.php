<?php

namespace App\Http\Controllers;

use App\Contracts\ClinicalDataAdapter;
use App\Http\Helpers\ApiResponse;
use App\Models\Clinical\ClinicalPatient;
use App\Services\PatientService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PatientController extends Controller
{
    public function __construct(
        private readonly PatientService $patientService,
    ) {}

    /**
     * GET /api/patients
     */
    public function index(Request $request): JsonResponse
    {
        $perPage = (int) $request->input('per_page', 50);
        $perPage = min(max($perPage, 1), 100);

        $patients = ClinicalPatient::rosterVisible()
            ->with('conditions:id,patient_id,concept_name')
            ->orderBy('last_name')
            ->orderBy('first_name')
            ->paginate($perPage);

        // Hide the eager-loaded conditions from the JSON (category uses them internally)
        $patients->getCollection()->each(fn ($p) => $p->makeHidden('conditions'));

        return ApiResponse::success($patients);
    }

    /**
     * GET /api/patients/search?q={query}
     */
    public function search(Request $request): JsonResponse
    {
        $request->validate([
            'q' => 'required|string|min:1|max:255',
            'limit' => 'sometimes|integer|min:1|max:100',
        ]);

        $results = $this->patientService->searchPatients(
            $request->input('q'),
            (int) $request->input('limit', 20),
        );

        return ApiResponse::success($results, 'Patients found');
    }

    /**
     * GET /api/patients/{patient}/profile
     *
     * Returns the complete history unless `sections` names the parts to load.
     */
    public function profile(Request $request, int $patient): JsonResponse
    {
        $sections = implode('|', ClinicalDataAdapter::PROFILE_SECTIONS);
        $request->validate([
            // Sections to return besides the patient, separated by commas. Others are absent. An empty list is an error. Example: conditions,visits
            'sections' => ['sometimes', 'required', 'string', "regex:/\\A({$sections})(,({$sections}))*\\z/"],
            // Leave out the FHIR or OMOP projection of each record. Example: true
            'records_only' => 'sometimes|boolean',
            // Return at most this many events per event section, newest first. `event_pages` then tells how to load the rest. Requires records_only. Example: 300
            'event_limit' => 'sometimes|integer|min:1|max:500|prohibited_unless:records_only,1,true',
        ]);

        $model = ClinicalPatient::find($patient);

        if (! $model) {
            return ApiResponse::error('Patient not found', 404);
        }

        $sections = $request->has('sections') ? explode(',', $request->string('sections')->toString()) : null;
        $profile = $request->has('event_limit')
            ? $this->patientService->getProfileWithEventPages((string) $model->id, $sections, $request->integer('event_limit'))
            : $this->patientService->getProfile((string) $model->id, $sections, $request->boolean('records_only'));

        return ApiResponse::success($profile, 'Patient profile retrieved');
    }

    /**
     * GET /api/patients/{patient}/stats
     */
    public function stats(int $patient): JsonResponse
    {
        $model = ClinicalPatient::find($patient);

        if (! $model) {
            return ApiResponse::error('Patient not found', 404);
        }

        $stats = $this->patientService->getStats((string) $model->id);

        return ApiResponse::success($stats, 'Patient stats retrieved');
    }

    /**
     * GET /api/patients/{patient}/notes
     */
    public function notes(Request $request, int $patient): JsonResponse
    {
        $model = ClinicalPatient::find($patient);

        if (! $model) {
            return ApiResponse::error('Patient not found', 404);
        }

        $perPage = min((int) $request->input('per_page', 50), 100);

        $paginator = $model->clinicalNotes()
            ->orderBy('authored_at', 'desc')
            ->paginate($perPage);

        return ApiResponse::paginated($paginator, 'Clinical notes retrieved');
    }

    /**
     * POST /api/patients
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'mrn' => 'required|string|max:100|unique:patients,mrn',
            'first_name' => 'required|string|max:255',
            'last_name' => 'required|string|max:255',
            'date_of_birth' => 'nullable|date',
            'sex' => 'nullable|string|max:20',
            'race' => 'nullable|string|max:100',
            'ethnicity' => 'nullable|string|max:100',
            'institution_id' => 'nullable|integer',
            'source_id' => 'nullable|string|max:255',
            'source_type' => 'nullable|string|max:255',
        ]);

        $patient = $this->patientService->createPatient($validated);

        return ApiResponse::success($patient->toArray(), 'Patient created', 201);
    }
}
