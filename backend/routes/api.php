<?php

use App\Http\Controllers\AbbyController;
use App\Http\Controllers\Admin\AiProviderController;
use App\Http\Controllers\Admin\AppSettingsController;
use App\Http\Controllers\Admin\AuthProviderController;
use App\Http\Controllers\Admin\RoleController;
use App\Http\Controllers\Admin\SystemHealthController;
use App\Http\Controllers\Admin\UserAuditController;
use App\Http\Controllers\Admin\UserController as AdminUserController;
use App\Http\Controllers\AiDecisionController;
use App\Http\Controllers\AiProxyController;
use App\Http\Controllers\Auth\OidcController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\Beacon\BeaconController;
use App\Http\Controllers\CaseAnnotationController;
use App\Http\Controllers\CaseController;
use App\Http\Controllers\CaseDiscussionController;
use App\Http\Controllers\CaseDocumentController;
use App\Http\Controllers\CaseTemplateController;
use App\Http\Controllers\Commons\ActivityController;
use App\Http\Controllers\Commons\AnnouncementController;
use App\Http\Controllers\Commons\AttachmentController;
use App\Http\Controllers\Commons\ChannelController;
use App\Http\Controllers\Commons\DirectMessageController;
use App\Http\Controllers\Commons\MemberController;
use App\Http\Controllers\Commons\MessageController;
use App\Http\Controllers\Commons\NotificationController;
use App\Http\Controllers\Commons\ObjectReferenceController;
use App\Http\Controllers\Commons\PinController;
use App\Http\Controllers\Commons\ReactionController;
use App\Http\Controllers\Commons\ReviewRequestController;
use App\Http\Controllers\Commons\WikiController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DecisionController;
use App\Http\Controllers\DiagnosticOdysseyController;
use App\Http\Controllers\DiscussionAttachmentController;
use App\Http\Controllers\EventController;
use App\Http\Controllers\FingerprintController;
use App\Http\Controllers\GenomicAnalysisController;
use App\Http\Controllers\GenomicsController;
use App\Http\Controllers\HealthController;
use App\Http\Controllers\HpoTermController;
use App\Http\Controllers\ImagingController;
use App\Http\Controllers\ImagingViewerController;
use App\Http\Controllers\MetricsController;
use App\Http\Controllers\Mme\MatchController;
use App\Http\Controllers\Mme\MmeSearchController;
use App\Http\Controllers\PatientCollaborationController;
use App\Http\Controllers\PatientController;
use App\Http\Controllers\PatientEventController;
use App\Http\Controllers\PatientFlagController;
use App\Http\Controllers\PatientTaskController;
use App\Http\Controllers\PeopleController;
use App\Http\Controllers\PhenotypeFeatureController;
use App\Http\Controllers\RadiogenomicsController;
use App\Http\Controllers\SearchController;
use App\Http\Controllers\SessionController;
use App\Http\Controllers\UserSettingsController;
use App\Http\Controllers\VariantClassificationController;
use App\Http\Controllers\VariantReanalysisController;
use App\Http\Controllers\WorkspaceController;
use App\Http\Middleware\RequireAssignedAccount;
use App\Http\Middleware\RequireConnectedMode;
use App\Http\Middleware\RequireDiscoveryEnabled;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API Routes
|--------------------------------------------------------------------------
*/

// Health checks (public) — liveness + dependency readiness.
Route::get('/health', [HealthController::class, 'live']);
Route::get('/health/ready', [HealthController::class, 'ready']);

// The metrics controller uses an independent scraper token. Only local and
// testing environments allow an unconfigured scraper.
Route::get('/metrics', [MetricsController::class, 'index'])
    ->middleware('throttle:60,1');

// MME (MatchMaker Exchange) — public inbound endpoint, peer-token authenticated
Route::post('/mme/v1/match', [MatchController::class, 'match'])
    ->middleware([RequireDiscoveryEnabled::class.':mme', 'mme.peer']);

// Beacon v2 — GA4GH public discovery endpoints (no auth required)
Route::prefix('beacon')->middleware(RequireDiscoveryEnabled::class.':beacon')->group(function () {
    Route::get('/', [BeaconController::class, 'index']);
    Route::get('/info', [BeaconController::class, 'info']);
    Route::get('/service-info', [BeaconController::class, 'serviceInfo']);
    Route::get('/configuration', [BeaconController::class, 'configuration']);
    Route::get('/map', [BeaconController::class, 'map']);
    Route::get('/entry_types', [BeaconController::class, 'entryTypes']);
    Route::get('/filtering_terms', [BeaconController::class, 'filteringTerms']);
    Route::get('/g_variants', [BeaconController::class, 'gVariants'])->middleware('throttle:60,1');
});

// Auth (public — tightly throttled)
Route::post('/auth/register', [AuthController::class, 'register'])->middleware([RequireConnectedMode::class, 'throttle:3,1']);
Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:5,1');
Route::get('/auth/providers', [OidcController::class, 'providers']);
Route::get('/auth/oidc/redirect', [OidcController::class, 'redirect'])->middleware([RequireConnectedMode::class, 'throttle:20,1']);
Route::get('/auth/oidc/callback', [OidcController::class, 'callback'])->middleware([RequireConnectedMode::class, 'throttle:20,1']);
Route::post('/auth/oidc/exchange', [OidcController::class, 'exchange'])->middleware([RequireConnectedMode::class, 'throttle:20,1']);

// Nginx checks a short-lived, study-scoped viewer grant for every image.
// Each series can require hundreds of requests. The controller audits grants.
Route::middleware('throttle:6000,1')
    ->get('/imaging/viewer-authorization/{studyUid}', [ImagingViewerController::class, 'authorizeStudy'])
    ->where('studyUid', '[0-9.]+');

// Auth (protected)
Route::middleware(['auth:sanctum', RequireAssignedAccount::class, 'throttle:api'])->group(function () {
    Route::post('/imaging/viewer-session', [ImagingViewerController::class, 'store'])->middleware('audit.phi:imaging');
    Route::get('/auth/user', [AuthController::class, 'user']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::post('/auth/change-password', [AuthController::class, 'changePassword']);

    Route::prefix('user')->controller(UserSettingsController::class)->group(function () {
        Route::put('/profile', 'updateProfile');
        Route::post('/avatar', 'uploadAvatar')->middleware('throttle:10,1');
        Route::delete('/avatar', 'removeAvatar');
        Route::get('/notification-preferences', 'preferences');
        Route::put('/notification-preferences', 'updatePreferences');
    });

    // Dashboard
    Route::get('/search', [SearchController::class, 'index'])->middleware('audit.phi:search');
    Route::get('/dashboard/stats', [DashboardController::class, 'stats'])->middleware('audit.phi:dashboard');
    Route::prefix('workspace')->middleware('audit.phi:dashboard')->group(function () {
        Route::get('/overview', [WorkspaceController::class, 'overview']);
        Route::get('/patients', [WorkspaceController::class, 'patients']);
    });

    // AI Service Proxy (forwards to FastAPI — rate limited: 30/min)
    Route::prefix('ai')->middleware('throttle:30,1')->middleware('audit.phi:ai')->group(function () {
        Route::post('{path}', [AiProxyController::class, 'proxy'])->where('path', '[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*');
        Route::get('{path}', [AiProxyController::class, 'proxyGet'])->where('path', '[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*');
    });

    // Abby AI (conversation CRUD — handled by Laravel directly)
    Route::prefix('abby')->middleware('audit.phi:abby')->group(function () {
        Route::get('/conversations', [AbbyController::class, 'conversations']);
        Route::post('/conversations', [AbbyController::class, 'createConversation']);
        Route::get('/conversations/{id}', [AbbyController::class, 'showConversation']);
        Route::delete('/conversations/{id}', [AbbyController::class, 'deleteConversation']);
        Route::post('/chat', [AbbyController::class, 'chat'])->middleware('throttle:30,1');
        Route::get('/profile', [AbbyController::class, 'profile']);
        Route::put('/profile', [AbbyController::class, 'updateProfile']);
        Route::post('/profile/reset', [AbbyController::class, 'resetProfile']);
        Route::post('/conversations/{id}/title', [AbbyController::class, 'generateTitle']);
    });

    // Patient Flags
    Route::middleware('audit.phi:patients')->group(function () {
        Route::get('/patients/{patient}/flags', [PatientFlagController::class, 'index']);
        Route::post('/patients/{patient}/flags', [PatientFlagController::class, 'store']);
        Route::patch('/flags/{flag}', [PatientFlagController::class, 'update']);
        Route::delete('/flags/{flag}', [PatientFlagController::class, 'destroy']);
    });

    // ── Rare Disease — Diagnostic Odyssey ──────────────────────────────
    // PHI access (open clinical workspace): audited via audit.phi:odyssey.
    Route::middleware('audit.phi:odyssey')->group(function () {
        Route::get('/patients/{patient}/odysseys', [DiagnosticOdysseyController::class, 'index']);
        Route::post('/patients/{patient}/odysseys', [DiagnosticOdysseyController::class, 'store']);
        Route::get('/odysseys', [DiagnosticOdysseyController::class, 'worklist']);
        Route::post('/odysseys/{odyssey}/import-phenopacket', [DiagnosticOdysseyController::class, 'importPhenopacket']);
        Route::get('/odysseys/{odyssey}', [DiagnosticOdysseyController::class, 'show']);
        Route::post('/odysseys/{odyssey}/transition', [DiagnosticOdysseyController::class, 'transition']);
        Route::get('/odysseys/{odyssey}/phenopacket', [DiagnosticOdysseyController::class, 'phenopacket']);
        Route::get('/odysseys/{odyssey}/phenotypes', [PhenotypeFeatureController::class, 'index']);
        Route::post('/odysseys/{odyssey}/phenotypes', [PhenotypeFeatureController::class, 'store']);
        Route::delete('/phenotypes/{phenotype}', [PhenotypeFeatureController::class, 'destroy']);

        // ── MME outbound search + match listing ──────────────────────────────
        Route::post('/odysseys/{odyssey}/mme-search', [MmeSearchController::class, 'search'])
            ->middleware(RequireDiscoveryEnabled::class.':mme');
        Route::get('/odysseys/{odyssey}/mme-matches', [MmeSearchController::class, 'list']);
    });

    // Rare Disease — HPO terminology proxy
    Route::get('/hpo/search', [HpoTermController::class, 'search'])
        ->middleware('throttle:60,1');

    // Patient Tasks
    Route::middleware('audit.phi:patients')->group(function () {
        Route::get('/patients/{patient}/tasks', [PatientTaskController::class, 'index']);
        Route::post('/patients/{patient}/tasks', [PatientTaskController::class, 'store']);
        Route::patch('/tasks/{task}', [PatientTaskController::class, 'update']);
        Route::delete('/tasks/{task}', [PatientTaskController::class, 'destroy']);

        // Patient Collaboration (aggregate)
        Route::get('/patients/{patient}/collaboration', [PatientCollaborationController::class, 'index']);
        Route::get('/patients/{patient}/decisions', [PatientCollaborationController::class, 'decisions']);
    });

    // Patient routes
    // PHI access (open clinical workspace): audited via audit.phi:patients.
    Route::prefix('patients')->middleware('audit.phi:patients')->group(function () {
        Route::get('/', [PatientController::class, 'index']);
        Route::get('/search', [PatientController::class, 'search']);
        Route::get('/{patient}/profile', [PatientController::class, 'profile']);
        Route::get('/{patient}/events', [PatientEventController::class, 'index'])->whereNumber('patient');
        Route::get('/{patient}/events.csv', [PatientEventController::class, 'export'])->whereNumber('patient');
        Route::get('/{patient}/stats', [PatientController::class, 'stats']);
        Route::get('/{patient}/notes', [PatientController::class, 'notes']);
        Route::post('/', [PatientController::class, 'store']);
    });

    // ── Imaging ──────────────────────────────────────────────────────────
    // PHI access (open clinical workspace): audited via audit.phi:imaging.
    Route::prefix('patients/{patient}/imaging')->middleware('audit.phi:imaging')->group(function () {
        Route::get('/', [ImagingController::class, 'index']);
        Route::get('/response-assessments', [ImagingController::class, 'responseAssessments']);
        Route::get('/{study}', [ImagingController::class, 'show']);
        Route::post('/{study}/measurements', [ImagingController::class, 'storeMeasurement']);
    });

    // ── Standalone Imaging ──────────────────────────────────────────────
    Route::prefix('imaging')->middleware('audit.phi:imaging')->group(function () {
        Route::get('/stats', [ImagingController::class, 'stats']);
        Route::get('/studies', [ImagingController::class, 'studies']);
        Route::post('/studies/index-from-dicomweb', [ImagingController::class, 'indexFromDicomweb']);
        Route::post('/studies/bulk-link', [ImagingController::class, 'bulkLinkStudies']);
        Route::post('/studies/auto-link', [ImagingController::class, 'autoLinkStudies']);
        Route::get('/ingestion-runs', [ImagingController::class, 'ingestionRuns']);
        Route::get('/ingestion-runs/{id}', [ImagingController::class, 'ingestionRunShow']);
        Route::get('/studies/{id}', [ImagingController::class, 'studyShow']);
        Route::post('/studies/{id}/index-series', [ImagingController::class, 'indexSeries']);
        Route::post('/studies/{id}/extract-nlp', [ImagingController::class, 'extractNlp']);
        Route::post('/studies/{id}/link-person', [ImagingController::class, 'linkStudyToPerson']);
        Route::get('/studies/{id}/measurements', [ImagingController::class, 'studyMeasurements']);
        Route::post('/studies/{id}/measurements', [ImagingController::class, 'createStudyMeasurement']);
        Route::post('/studies/{id}/ai-extract', [ImagingController::class, 'aiExtractMeasurements']);
        Route::get('/studies/{id}/suggest-template', [ImagingController::class, 'suggestTemplate']);
        Route::put('/measurements/{id}', [ImagingController::class, 'updateMeasurement']);
        Route::delete('/measurements/{id}', [ImagingController::class, 'destroyMeasurement']);
        Route::get('/features', [ImagingController::class, 'features']);
        Route::get('/criteria', [ImagingController::class, 'criteriaIndex']);
        Route::post('/criteria', [ImagingController::class, 'criteriaStore']);
        Route::delete('/criteria/{id}', [ImagingController::class, 'criteriaDestroy']);
        Route::get('/analytics/population', [ImagingController::class, 'populationAnalytics']);
        Route::post('/import-local/trigger', [ImagingController::class, 'importLocalTrigger']);
        Route::get('/patients', [ImagingController::class, 'patientsWithImaging']);
        Route::get('/patients/{personId}/timeline', [ImagingController::class, 'patientTimeline']);
        Route::get('/patients/{personId}/studies', [ImagingController::class, 'patientStudies']);
        Route::get('/patients/{personId}/measurements', [ImagingController::class, 'patientMeasurements']);
        Route::get('/patients/{personId}/measurements/trends', [ImagingController::class, 'measurementTrends']);
        Route::get('/patients/{personId}/response-assessments', [ImagingController::class, 'patientResponseAssessments']);
        Route::post('/patients/{personId}/response-assessments', [ImagingController::class, 'createResponseAssessment']);
        Route::post('/patients/{personId}/compute-response', [ImagingController::class, 'computeResponse']);
        Route::post('/patients/{personId}/assess-preview', [ImagingController::class, 'assessPreview']);
    });

    // ── Genomics ──────────────────────────────────────────────────────────
    // PHI access (open clinical workspace): audited via audit.phi:genomics.
    Route::prefix('genomics')->middleware('audit.phi:genomics')->group(function () {
        Route::get('/analysis/survival', [GenomicAnalysisController::class, 'survival']);
        Route::get('/analysis/treatment-matrix', [GenomicAnalysisController::class, 'treatmentMatrix']);
        Route::get('/analysis/characterization', [GenomicAnalysisController::class, 'characterization']);
        Route::get('/tumor-board/{patient}', [GenomicAnalysisController::class, 'tumorBoard'])->whereNumber('patient');
        Route::get('/stats', [GenomicsController::class, 'stats']);
        Route::get('/uploads', [GenomicsController::class, 'listUploads']);
        Route::post('/uploads', [GenomicsController::class, 'storeUpload']);
        Route::get('/uploads/{id}', [GenomicsController::class, 'showUpload']);
        Route::get('/uploads/{id}/staged-variants', [GenomicsController::class, 'stagedVariants'])->whereNumber('id');
        Route::delete('/uploads/{id}', [GenomicsController::class, 'destroyUpload']);
        Route::post('/uploads/{id}/match-persons', [GenomicsController::class, 'matchPersons']);
        Route::post('/uploads/{id}/import', [GenomicsController::class, 'importToOmop']);
        Route::post('/uploads/{id}/annotate-clinvar', [GenomicsController::class, 'annotateClinVar']);
        Route::get('/variants', [GenomicsController::class, 'listVariants']);
        Route::get('/variants/{id}', [GenomicsController::class, 'showVariant']);
        Route::get('/patients/{patient}/variant-summary', [GenomicsController::class, 'variantSummary'])->whereNumber('patient');
        Route::get('/patients/{patient}/fhir-report', [GenomicsController::class, 'fhirReport']);
        Route::get('/criteria', [GenomicsController::class, 'listCriteria']);
        Route::post('/criteria', [GenomicsController::class, 'storeCriterion']);
        Route::put('/criteria/{id}', [GenomicsController::class, 'updateCriterion']);
        Route::delete('/criteria/{id}', [GenomicsController::class, 'destroyCriterion']);
        Route::get('/clinvar/status', [GenomicsController::class, 'clinvarStatus']);
        Route::get('/clinvar/search', [GenomicsController::class, 'clinvarSearch']);
        Route::post('/clinvar/sync', [GenomicsController::class, 'clinvarSync']);
        Route::get('/interactions', [GenomicsController::class, 'interactions']);
    });

    // ── Radiogenomics ─────────────────────────────────────────────────────
    Route::prefix('radiogenomics')->middleware('audit.phi:radiogenomics')->group(function () {
        Route::get('/patients/{patientId}', [RadiogenomicsController::class, 'patientPanel']);
        Route::get('/variant-drug-interactions', [RadiogenomicsController::class, 'variantDrugInteractions']);
    });

    // ── Variant reanalysis (KB-change alerts) ───────────────────────────
    Route::middleware('audit.phi:genomics')->group(function () {
        Route::post('/genomic-variants/{variant}/canonicalize', [VariantReanalysisController::class, 'canonicalize']);
        Route::get('/patients/{patient}/kb-alerts', [VariantReanalysisController::class, 'patientAlerts']);
        Route::get('/kb-alerts', [VariantReanalysisController::class, 'worklist']);
        Route::post('/kb-alerts/{alert}/acknowledge', [VariantReanalysisController::class, 'acknowledge']);

        // ── ACMG variant classification ─────────────────────────────────────
        Route::get('/acmg/criteria', [VariantClassificationController::class, 'catalog']);
        Route::get('/genomic-variants/{variant}/classifications', [VariantClassificationController::class, 'index']);
        Route::post('/genomic-variants/{variant}/classifications', [VariantClassificationController::class, 'store']);
        Route::get('/classifications/{classification}', [VariantClassificationController::class, 'show']);
        Route::post('/classifications/{classification}/criteria', [VariantClassificationController::class, 'addCriterion']);
        Route::delete('/classification-criteria/{criterion}', [VariantClassificationController::class, 'destroyCriterion']);
        Route::post('/classifications/{classification}/confirm', [VariantClassificationController::class, 'confirm']);
    });

    // ── Fingerprint (Similarity Engine) ──────────────────────────────────
    Route::prefix('fingerprint')->middleware(['audit.phi:fingerprint', 'permission:fingerprint.view'])->group(function () {
        // Reading the view also requires a role that can review fingerprint data.
        Route::get('/weights', [FingerprintController::class, 'listWeights']);
        Route::get('/weights/active', [FingerprintController::class, 'activeWeights']);
        Route::get('/stats', [FingerprintController::class, 'stats']);
        Route::get('/patients/{id}', [FingerprintController::class, 'showFingerprint']);
        Route::get('/patients/{id}/outcome', [FingerprintController::class, 'showOutcome']);

        // Search access
        Route::post('/search', [FingerprintController::class, 'search'])->middleware('permission:fingerprint.search');

        // Encode access (attending physician or admin)
        Route::post('/patients/{id}/encode', [FingerprintController::class, 'encode'])->middleware('permission:fingerprint.encode');
        Route::post('/encode-batch', [FingerprintController::class, 'encodeBatch'])->middleware('permission:fingerprint.admin');

        // Assessment access (attending physician, specialist, or admin)
        Route::put('/patients/{id}/outcome/assess', [FingerprintController::class, 'assessOutcome'])->middleware('permission:fingerprint.assess');
    });

    // ── People ────────────────────────────────────────────────────────────
    Route::get('/people', [PeopleController::class, 'index'])->middleware('throttle:60,1');

    // ── Case Templates ────────────────────────────────────────────────────
    Route::get('/case-templates', [CaseTemplateController::class, 'index']);
    Route::get('/case-templates/{slug}', [CaseTemplateController::class, 'show']);

    // ── Events ────────────────────────────────────────────────────────────
    Route::get('events/upcoming', [EventController::class, 'upcoming']);
    Route::apiResource('events', EventController::class);

    // ── Cases ─────────────────────────────────────────────────────────────
    Route::middleware('audit.phi:cases')->group(function () {
        Route::apiResource('cases', CaseController::class);
        Route::post('cases/{case}/transition', [CaseController::class, 'transition'])->whereNumber('case');
        Route::post('cases/{case}/restore', [CaseController::class, 'restore'])->whereNumber('case');
        Route::get('cases/{case}/team/candidates', [CaseController::class, 'teamCandidates'])->whereNumber('case');
        Route::post('cases/{case}/team', [CaseController::class, 'addTeamMember']);
        Route::delete('cases/{case}/team/{user}', [CaseController::class, 'removeTeamMember']);

        // Case sub-resources
        Route::get('cases/{case}/discussions', [CaseDiscussionController::class, 'index']);
        Route::post('cases/{case}/discussions', [CaseDiscussionController::class, 'store']);
        Route::post('discussions/{discussion}/attachments', [DiscussionAttachmentController::class, 'store'])->whereNumber('discussion')->middleware('throttle:20,1');
        Route::get('discussion-attachments/{attachment}/download', [DiscussionAttachmentController::class, 'download'])->whereNumber('attachment');
        Route::get('cases/{case}/annotations', [CaseAnnotationController::class, 'index']);
        Route::post('cases/{case}/annotations', [CaseAnnotationController::class, 'store']);
        Route::get('cases/{case}/documents', [CaseDocumentController::class, 'index']);
        Route::post('cases/{case}/documents', [CaseDocumentController::class, 'store'])->middleware('throttle:10,1');
        Route::get('documents/{document}/download', [CaseDocumentController::class, 'download'])->whereNumber('document');
        Route::delete('documents/{document}', [CaseDocumentController::class, 'destroy']);
    });

    // ── Sessions ─────────────────────────────────────────────────────────
    Route::middleware('audit.phi:sessions')->group(function () {
        Route::apiResource('sessions', SessionController::class);
        Route::post('sessions/{session}/start', [SessionController::class, 'start']);
        Route::post('sessions/{session}/end', [SessionController::class, 'end']);
        Route::post('sessions/{session}/cancel', [SessionController::class, 'cancel']);
        Route::post('sessions/{session}/cases', [SessionController::class, 'addCase']);
        Route::put('sessions/{session}/cases/reorder', [SessionController::class, 'reorderCases']);
        Route::patch('sessions/{session}/cases/{sessionCase}', [SessionController::class, 'updateCase']);
        Route::delete('sessions/{session}/cases/{sessionCase}', [SessionController::class, 'removeCase']);
        Route::post('sessions/{session}/join', [SessionController::class, 'join']);
        Route::post('sessions/{session}/leave', [SessionController::class, 'leave']);
        Route::post('sessions/{session}/participants', [SessionController::class, 'invite']);
        Route::delete('sessions/{session}/participants/{userId}', [SessionController::class, 'removeParticipant'])->whereNumber('userId');
    });

    // ── Decisions ────────────────────────────────────────────────────────
    Route::middleware('audit.phi:decisions')->group(function () {
        Route::get('decisions/dashboard', [DecisionController::class, 'dashboard']);
        Route::get('decisions/{decision}', [DecisionController::class, 'show'])->whereNumber('decision');
        Route::get('decisions/{decision}/votes', [DecisionController::class, 'votes']);
        Route::get('decisions/{decision}/follow-ups', [DecisionController::class, 'followUps']);
        Route::get('cases/{case}/decisions', [DecisionController::class, 'index']);
        Route::post('cases/{case}/decisions/draft', [AiDecisionController::class, 'draft']);
        Route::post('cases/{case}/decisions', [DecisionController::class, 'store']);
        Route::patch('decisions/{decision}', [DecisionController::class, 'update']);
        Route::post('decisions/{decision}/vote', [DecisionController::class, 'vote']);
        Route::post('decisions/{decision}/finalize', [DecisionController::class, 'finalize']);
        Route::post('decisions/{decision}/follow-ups', [DecisionController::class, 'addFollowUp']);
        Route::patch('follow-ups/{followUp}', [DecisionController::class, 'updateFollowUp']);
    });

    // ── Commons Workspace ────────────────────────────────────────────────
    Route::prefix('commons')->middleware('audit.phi:commons')->group(function () {
        Route::post('/abby/feedback', [AbbyController::class, 'feedback']);
        // Channels
        Route::get('channels', [ChannelController::class, 'index']);
        Route::post('channels', [ChannelController::class, 'store']);
        Route::get('channels/unread', [MemberController::class, 'unreadCounts']);
        Route::get('channels/{slug}', [ChannelController::class, 'show']);
        Route::patch('channels/{slug}', [ChannelController::class, 'update']);
        Route::post('channels/{slug}/archive', [ChannelController::class, 'archive']);
        Route::post('channels/{slug}/restore', [ChannelController::class, 'restore']);

        // Messages
        Route::get('channels/{slug}/messages', [MessageController::class, 'index']);
        Route::post('channels/{slug}/messages', [MessageController::class, 'store']);
        Route::get('messages/search', [MessageController::class, 'search']);
        Route::patch('messages/{id}', [MessageController::class, 'update']);
        Route::delete('messages/{id}', [MessageController::class, 'destroy']);
        Route::get('channels/{slug}/messages/{messageId}/replies', [MessageController::class, 'replies']);

        // Members
        Route::get('channels/{slug}/members', [MemberController::class, 'index']);
        Route::post('channels/{slug}/members', [MemberController::class, 'store']);
        Route::delete('channels/{slug}/members/{memberId}', [MemberController::class, 'destroy']);
        Route::patch('channels/{slug}/members/{memberId}', [MemberController::class, 'updatePreference']);
        Route::post('channels/{slug}/read', [MemberController::class, 'markRead']);

        // Reactions
        Route::post('messages/{id}/reactions', [ReactionController::class, 'toggle']);

        // Pinned messages
        Route::get('channels/{slug}/pins', [PinController::class, 'index']);
        Route::post('channels/{slug}/pins', [PinController::class, 'store']);
        Route::delete('channels/{slug}/pins/{pinId}', [PinController::class, 'destroy']);

        // Direct messages
        Route::get('dm', [DirectMessageController::class, 'index']);
        Route::post('dm', [DirectMessageController::class, 'store']);

        // Object references
        Route::get('objects/search', [ObjectReferenceController::class, 'search']);
        Route::get('objects/{type}/{id}/discussions', [ObjectReferenceController::class, 'discussions']);

        // File attachments
        Route::post('channels/{slug}/attachments', [AttachmentController::class, 'store']);
        Route::get('attachments/{id}/download', [AttachmentController::class, 'download']);
        Route::delete('attachments/{id}', [AttachmentController::class, 'destroy']);

        // Review requests
        Route::get('channels/{slug}/reviews', [ReviewRequestController::class, 'index']);
        Route::post('channels/{slug}/reviews', [ReviewRequestController::class, 'store']);
        Route::patch('reviews/{id}/resolve', [ReviewRequestController::class, 'resolve']);

        // Notifications
        Route::get('notifications', [NotificationController::class, 'index']);
        Route::get('notifications/unread-count', [NotificationController::class, 'unreadCount']);
        Route::post('notifications/mark-read', [NotificationController::class, 'markRead']);

        // Activity feed
        Route::get('activities', [ActivityController::class, 'global']);
        Route::get('channels/{slug}/activities', [ActivityController::class, 'index']);

        // Announcements
        Route::get('announcements', [AnnouncementController::class, 'index']);
        Route::post('announcements', [AnnouncementController::class, 'store']);
        Route::patch('announcements/{id}', [AnnouncementController::class, 'update']);
        Route::delete('announcements/{id}', [AnnouncementController::class, 'destroy']);
        Route::post('announcements/{id}/bookmark', [AnnouncementController::class, 'bookmark']);

        // Wiki / Knowledge Base
        Route::get('wiki', [WikiController::class, 'index']);
        Route::post('wiki', [WikiController::class, 'store']);
        Route::get('wiki/{slug}', [WikiController::class, 'show']);
        Route::patch('wiki/{slug}', [WikiController::class, 'update']);
        Route::delete('wiki/{slug}', [WikiController::class, 'destroy']);
        Route::get('wiki/{slug}/revisions', [WikiController::class, 'revisions']);
    });

    // ── App Settings ─────────────────────────────────────────────────────
    Route::get('/app-settings', [AppSettingsController::class, 'index']);
    Route::patch('/app-settings', [AppSettingsController::class, 'update'])->middleware('role:super-admin');

    // ── Admin Panel (requires admin or super-admin role) ─────────────────
    Route::prefix('admin')->middleware('role:admin|super-admin')->group(function () {

        // User management
        Route::get('/users', [AdminUserController::class, 'index']);
        Route::post('/users', [AdminUserController::class, 'store']);
        Route::get('/users/roles', [AdminUserController::class, 'roles']);
        Route::get('/users/{user}', [AdminUserController::class, 'show']);
        Route::put('/users/{user}', [AdminUserController::class, 'update']);
        Route::put('/users/{user}/active', [AdminUserController::class, 'setActive']);
        Route::delete('/users/{user}', [AdminUserController::class, 'destroy']);
        Route::put('/users/{user}/roles', [AdminUserController::class, 'syncRoles']);
        Route::get('/users/{user}/audit', [UserAuditController::class, 'forUser']);

        // User Audit Log
        Route::prefix('user-audit')->group(function () {
            Route::get('/', [UserAuditController::class, 'index']);
            Route::get('/summary', [UserAuditController::class, 'summary']);
        });

        // Role & permission management (super-admin only)
        Route::middleware('role:super-admin')->group(function () {
            Route::get('/roles', [RoleController::class, 'index']);
            Route::post('/roles', [RoleController::class, 'store']);
            Route::get('/roles/permissions', [RoleController::class, 'permissions']);
            Route::get('/roles/{role}', [RoleController::class, 'show']);
            Route::put('/roles/{role}', [RoleController::class, 'update']);
            Route::delete('/roles/{role}', [RoleController::class, 'destroy']);
        });

        // Auth provider configuration (super-admin only)
        Route::middleware(['role:super-admin', RequireConnectedMode::class.':read-only'])->prefix('auth-providers')->group(function () {
            Route::get('/', [AuthProviderController::class, 'index']);
            Route::get('/{providerType}', [AuthProviderController::class, 'show']);
            Route::put('/{providerType}', [AuthProviderController::class, 'update']);
            Route::post('/{providerType}/enable', [AuthProviderController::class, 'enable']);
            Route::post('/{providerType}/disable', [AuthProviderController::class, 'disable']);
            Route::post('/{providerType}/test', [AuthProviderController::class, 'test']);
        });

        // AI provider configuration (super-admin only)
        Route::middleware(['role:super-admin', RequireConnectedMode::class.':read-only'])->prefix('ai-providers')->group(function () {
            Route::get('/', [AiProviderController::class, 'index']);
            Route::get('/{type}', [AiProviderController::class, 'show']);
            Route::put('/{type}', [AiProviderController::class, 'update']);
            Route::post('/{type}/enable', [AiProviderController::class, 'enable']);
            Route::post('/{type}/disable', [AiProviderController::class, 'disable']);
            Route::post('/{type}/activate', [AiProviderController::class, 'activate']);
            Route::post('/{type}/test', [AiProviderController::class, 'test']);
        });

        // System health (admin+)
        Route::get('/system-health', [SystemHealthController::class, 'index']);
        Route::get('/system-health/{key}', [SystemHealthController::class, 'show']);
    });
});
