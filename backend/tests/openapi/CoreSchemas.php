<?php

namespace Tests\openapi;

use App\Http\Controllers\GenomicsController;
use App\Models\CaseAnnotation;
use App\Models\CaseDiscussion;
use App\Models\CaseDocument;
use App\Models\CaseTeamMember;
use App\Models\ClinicalCase;
use App\Models\Commons\Attachment;
use App\Models\Decision;
use App\Models\Session;
use App\Models\SessionCase;
use App\Models\SessionParticipant;
use App\Models\User;
use App\Services\AuthService;
use Illuminate\Database\Eloquent\Model;
use LogicException;
use stdClass;

/**
 * Typed bodies for the access, settings, case, session and upload workflows, plus request
 * bodies that controllers read without validation rules.
 *
 * Types use a short form: "string", "string?" when nullable, "date-time", "#Name" for a
 * component, "#Name?" and "[#Name]" for a list. Generation fails if a model or formatter
 * gains a field that is not typed here, so these cannot fall behind silently.
 */
final class CoreSchemas
{
    /** @return array<string, array<string, mixed>> */
    public static function components(): array
    {
        $timestamps = ['created_at' => 'date-time?', 'updated_at' => 'date-time?'];

        return [
            'Pagination' => self::object([
                'total' => 'integer', 'page' => 'integer', 'per_page' => 'integer', 'last_page' => 'integer',
            ]),
            'CurrentUser' => self::formatted(AuthService::class, 'formatUser', [
                'id' => 'integer', 'name' => 'string', 'email' => 'string', 'phone' => 'string?',
                'phone_number' => 'string?', 'job_title' => 'string?', 'department' => 'string?',
                'organization' => 'string?', 'bio' => 'string?', 'avatar' => 'string?',
                'must_change_password' => 'boolean', 'is_active' => 'boolean', 'last_login_at' => 'date-time?',
                'roles' => '[string]', 'permissions' => '[string]', ...$timestamps,
            ]),
            'UserSummary' => self::object(['id' => 'integer', 'name' => 'string', 'email' => 'string'], ['id', 'name']),
            'TeamCandidate' => self::object(['id' => 'integer', 'name' => 'string'], ['id', 'name']),
            'User' => self::model(User::class, [
                'name' => 'string', 'email' => 'string', 'phone' => 'string?', 'avatar' => 'string?',
                'must_change_password' => 'boolean', 'is_active' => 'boolean', 'institution_id' => 'string?',
                'last_login_at' => 'date-time?', 'email_verified_at' => 'date-time?', ...$timestamps,
            ]),
            'NotificationPreferences' => self::object([
                'notification_email' => 'boolean', 'notification_sms' => 'boolean', 'phone_number' => 'string?',
                'notification_preferences' => self::object([
                    'analysis_completed' => 'boolean', 'analysis_failed' => 'boolean', 'case_reviewed' => 'boolean',
                    'study_completed' => 'boolean', 'daily_digest' => 'boolean',
                    'daily_digest_mode' => ['type' => 'string', 'enum' => ['always', 'alerts_only']],
                ]),
            ]),
            'AppSettings' => self::object([
                'default_sql_dialect' => 'string', 'updated_at' => 'date-time?',
                'available_dialects' => ['type' => 'array', 'items' => self::object(['value' => 'string', 'label' => 'string'])],
            ]),
            'Patient' => self::object([
                'id' => 'integer', 'mrn' => 'string', 'first_name' => 'string', 'last_name' => 'string',
                'date_of_birth' => 'date-time?', 'sex' => 'string?', 'race' => 'string?', 'ethnicity' => 'string?',
                'deceased_at' => 'date-time?', 'institution_id' => 'integer?', 'source_id' => 'string?',
                'source_type' => 'string?', 'category' => 'string?', ...$timestamps,
            ], ['id']),
            'Case' => self::model(ClinicalCase::class, [
                'title' => 'string', 'specialty' => 'string', 'urgency' => 'string', 'status' => 'string',
                'patient_id' => 'integer?', 'case_type' => 'string', 'clinical_question' => 'string?',
                'summary' => 'string?', 'created_by' => 'integer', 'institution_id' => 'integer?',
                'scheduled_at' => 'date-time?', 'closed_at' => 'date-time?', 'template_id' => 'integer?',
                'state' => 'string?',
                'structured_data' => ['description' => 'Object keyed by template field. An empty value is returned as [].'],
                'deleted_at' => 'date-time?', ...$timestamps,
                'creator' => '#User?', 'patient' => '#Patient?', 'team_members' => '[#CaseTeamMember]',
                'template' => ['type' => 'object', 'nullable' => true],
                'can_update' => 'boolean', 'allowed_transitions' => '[string]',
                'agenda_sessions' => ['type' => 'array', 'items' => self::object(['id' => 'integer', 'title' => 'string', 'status' => 'string'])],
                'annotations' => '[#CaseAnnotation]', 'discussions' => '[#CaseDiscussion]',
                'documents' => '[#CaseDocument]', 'decisions' => '[#Decision]',
                'team_members_count' => 'integer', 'discussions_count' => 'integer', 'annotations_count' => 'integer',
                'documents_count' => 'integer', 'decisions_count' => 'integer',
            ]),
            'CaseTeamMember' => self::model(CaseTeamMember::class, [
                'case_id' => 'integer', 'user_id' => 'integer', 'role' => 'string', 'invited_at' => 'date-time',
                'accepted_at' => 'date-time?', ...$timestamps, 'user' => '#User?',
            ]),
            'CaseAnnotation' => self::model(CaseAnnotation::class, [
                'case_id' => 'integer', 'user_id' => 'integer', 'domain' => 'string', 'record_ref' => 'string?',
                'content' => 'string', 'anchored_to' => ['nullable' => true, 'description' => 'JSON value, or null.'],
                'patient_id' => 'integer?', ...$timestamps, 'user' => '#User?',
            ]),
            'CaseDiscussion' => self::model(CaseDiscussion::class, [
                'case_id' => 'integer', 'user_id' => 'integer', 'parent_id' => 'integer?', 'content' => 'string',
                'domain' => 'string?', 'record_ref' => 'string?', 'patient_id' => 'integer?',
                'deleted_at' => 'date-time?', ...$timestamps, 'user' => '#User?', 'replies' => '[#CaseDiscussion]',
                'attachments' => ['type' => 'array', 'items' => ['type' => 'object']],
            ]),
            'CaseDocument' => self::model(CaseDocument::class, [
                'case_id' => 'integer', 'uploaded_by' => 'integer', 'filename' => 'string', 'filepath' => 'string',
                'mime_type' => 'string', 'size' => 'integer', 'document_type' => 'string', 'description' => 'string?',
                ...$timestamps, 'uploader' => '#User?',
            ]),
            'Decision' => self::model(Decision::class, [
                'case_id' => 'integer', 'session_id' => 'integer?', 'patient_id' => 'integer?',
                'proposed_by' => 'integer', 'decision_type' => 'string', 'recommendation' => 'string',
                'rationale' => 'string?', 'guideline_reference' => 'string?', 'status' => 'string',
                'finalized_at' => 'date-time?', 'finalized_by' => 'integer?', 'urgency' => 'string',
                'record_refs' => ['nullable' => true, 'description' => 'JSON value, or null.'],
                'board_review' => ['nullable' => true, ...self::object([
                    'candidacy' => ['type' => 'string', 'enum' => ['undecided', 'candidate', 'deferred', 'not_candidate']],
                    'optimization_plan' => 'string?', 'procedural_plan' => 'string?', 'follow_up_plan' => 'string?',
                ], ['candidacy'])],
                'ai_generated' => 'boolean', 'ai_model' => 'string?', 'ai_confidence' => 'number?',
                'ai_rationale' => 'string?', 'ai_drafted_at' => 'date-time?',
                'ai_review_metrics' => ['type' => 'object', 'nullable' => true],
                'ai_sources' => ['type' => 'array', 'nullable' => true, 'items' => ['type' => 'object']], ...$timestamps,
            ]),
            'Session' => self::model(Session::class, [
                'title' => 'string', 'description' => 'string?', 'scheduled_at' => 'date-time',
                'duration_minutes' => 'integer', 'status' => 'string', 'session_type' => 'string',
                'created_by' => 'integer', 'institution_id' => 'integer?', 'started_at' => 'date-time?',
                'ended_at' => 'date-time?', 'notes' => 'string?', 'deleted_at' => 'date-time?', ...$timestamps,
                'creator' => '#UserSummary?', 'session_cases' => '[#SessionCase]',
                'participants' => '[#SessionParticipant]',
                'session_cases_count' => 'integer', 'participants_count' => 'integer',
            ]),
            'SessionCase' => self::model(SessionCase::class, [
                'session_id' => 'integer', 'case_id' => 'integer', 'order' => 'integer', 'presenter_id' => 'integer?',
                'time_allotted_minutes' => 'integer', 'status' => 'string', ...$timestamps,
                'clinical_case' => ['nullable' => true, 'allOf' => [self::ref('Case')],
                    'description' => 'Null when the user may not open the case.'],
                'presenter' => '#UserSummary?',
            ]),
            'SessionParticipant' => self::model(SessionParticipant::class, [
                'session_id' => 'integer', 'user_id' => 'integer', 'role' => 'string', 'joined_at' => 'date-time?',
                'left_at' => 'date-time?', ...$timestamps, 'user' => '#UserSummary?',
            ]),
            'GenomicUpload' => self::formatted(GenomicsController::class, 'formatUpload', [
                'id' => 'integer', 'source_id' => 'integer', 'created_by' => 'integer?', 'uploaded_by' => 'integer?',
                'filename' => 'string', 'original_filename' => 'string', 'stored_path' => 'string',
                'file_format' => 'string', 'file_size_bytes' => 'integer', 'file_size' => 'integer',
                'status' => ['type' => 'string', 'enum' => ['pending', 'parsing', 'mapped', 'review', 'imported', 'failed']],
                'raw_status' => 'string', 'genome_build' => 'string?', 'sample_id' => 'string?',
                'total_variants' => 'integer', 'mapped_variants' => 'integer', 'unmapped_variants' => 'integer',
                'review_required' => 'integer', 'error_message' => 'string?',
                'last_result' => ['type' => 'object', 'nullable' => true],
                'parsed_at' => 'date-time?', 'matched_at' => 'date-time?', 'imported_at' => 'date-time?',
                'clinvar_annotated_at' => 'date-time?', ...$timestamps,
            ]),
            'Attachment' => self::model(Attachment::class, [
                'message_id' => 'integer', 'user_id' => 'integer', 'original_name' => 'string',
                'stored_path' => 'string', 'mime_type' => 'string', 'size_bytes' => 'integer',
            ]),
        ];
    }

    /** @return array<string, array<string, mixed>> full success body by route key */
    public static function successBodies(): array
    {
        $one = fn (string|array $type): array => ResponseReader::envelope(self::type($type));
        $page = fn (string $type): array => ResponseReader::paginated(self::type($type));
        $login = self::object(['token' => 'string', 'access_token' => 'string', 'user' => '#CurrentUser']);
        $upload = fn (array $counts): array => $one(self::object([
            'operation' => self::object(['name' => 'string', 'status' => 'string', 'performed' => 'boolean']),
            'upload' => '#GenomicUpload',
            'result' => self::object($counts),
        ]));
        $count = fn (string ...$names): array => array_fill_keys($names, 'integer');

        return [
            'POST api/auth/login' => $login,
            'POST api/auth/oidc/exchange' => $login,
            'GET api/auth/user' => self::ref('CurrentUser'),
            'GET api/auth/providers' => self::object([
                'oidc_enabled' => 'boolean', 'oidc_label' => 'string', 'oidc_redirect_path' => 'string',
            ]),
            'POST api/auth/change-password' => self::object([
                'message' => 'string', 'access_token' => 'string', 'user' => '#CurrentUser',
            ]),
            'PUT api/user/profile' => self::object(['message' => 'string', 'user' => '#CurrentUser']),
            'POST api/user/avatar' => self::object(['message' => 'string', 'avatar' => 'string']),
            'GET api/user/notification-preferences' => self::ref('NotificationPreferences'),
            'PUT api/user/notification-preferences' => self::ref('NotificationPreferences'),
            'GET api/app-settings' => self::object(['data' => '#AppSettings']),
            'PATCH api/app-settings' => self::object(['data' => '#AppSettings']),

            'GET api/cases' => $page('#Case'),
            'POST api/cases' => ResponseReader::envelope(self::ref('Case'), self::object([
                'warnings' => ['type' => 'array', 'items' => new stdClass],
            ])),
            'GET api/cases/{}' => $one('#Case'),
            'PUT api/cases/{}' => ResponseReader::envelope(self::ref('Case'), self::object([
                'warnings' => '[string]',
            ])),
            'POST api/cases/{}/transition' => $one('#Case'),
            'POST api/cases/{}/team' => $one('#CaseTeamMember'),
            'GET api/cases/{}/team/candidates' => $one('[#TeamCandidate]'),
            'GET api/cases/{}/documents' => $one('[#CaseDocument]'),
            'POST api/cases/{}/documents' => $one('#CaseDocument'),

            'GET api/sessions' => $page('#Session'),
            'POST api/sessions' => $one('#Session'),
            'GET api/sessions/{}' => $one('#Session'),
            'PUT api/sessions/{}' => $one('#Session'),
            'POST api/sessions/{}/start' => $one('#Session'),
            'POST api/sessions/{}/end' => $one('#Session'),
            'POST api/sessions/{}/cases' => $one('#SessionCase'),
            'PATCH api/sessions/{}/cases/{}' => $one('#SessionCase'),
            'POST api/sessions/{}/join' => $one('#SessionParticipant'),
            'POST api/sessions/{}/leave' => $one('#SessionParticipant'),

            'GET api/genomics/uploads' => $page('#GenomicUpload'),
            'POST api/genomics/uploads' => $one('#GenomicUpload'),
            'GET api/genomics/uploads/{}' => $one('#GenomicUpload'),
            'POST api/genomics/uploads/{}/match-persons' => $upload(
                $count('candidates', 'matched', 'unmatched', 'review_required'),
            ),
            'POST api/genomics/uploads/{}/import' => $upload(
                [...$count('created', 'updated', 'skipped', 'written'), 'errors' => '[string]'],
            ),
            'POST api/genomics/uploads/{}/annotate-clinvar' => $upload($count(
                'eligible', 'annotated', 'already_annotated', 'missing_reference', 'build_unconfirmed', 'skipped',
            )),
            'POST api/commons/channels/{}/attachments' => self::object(['data' => '#Attachment']),
        ];
    }

    /** @return array<string, array<string, mixed>> request body by route key */
    public static function requestBodies(): array
    {
        $term = fn (string $description): array => ['description' => $description, ...self::object([
            'id' => ['type' => 'string', 'pattern' => '^HP:\d{7}$', 'example' => 'HP:0001250'], 'label' => 'string',
        ], ['id'])];

        return [
            'POST api/auth/oidc/exchange' => self::json(self::object([
                'code' => ['type' => 'string', 'description' => 'Single-use code from the /auth/callback redirect.'],
            ])),
            'POST api/ai/{}' => self::json([
                'type' => 'object',
                'description' => 'Forwarded to the AI service, which defines the other fields for each path.',
                'properties' => ['case_id' => [
                    'type' => 'integer', 'minimum' => 1,
                    'description' => 'Required for copilot/case-brief and abby/draft-decision, optional for '
                        .'copilot/summarize. The user must be allowed to open the case.',
                ]],
                'additionalProperties' => true,
            ]),
            'POST api/odysseys/{}/import-phenopacket' => self::json([
                'type' => 'object',
                'description' => 'GA4GH Phenopacket v2. Only phenotypicFeatures is read; terms already recorded are skipped.',
                'properties' => ['phenotypicFeatures' => ['type' => 'array', 'items' => self::object([
                    'type' => $term('Observed HPO term.'),
                    'excluded' => ['type' => 'boolean', 'default' => false],
                    'onset' => self::object(['ontologyClass' => $term('Onset HPO term.')], []),
                    'severity' => $term('Severity HPO term.'),
                    'frequency' => $term('Frequency HPO term.'),
                ], ['type'])]],
                'additionalProperties' => true,
            ]),
            'POST api/commons/channels/{}/members' => self::json(self::object([
                'user_id' => [
                    'type' => 'integer',
                    'description' => 'User to add to a private channel. Defaults to the caller; ignored for public channels.',
                ],
            ], []), required: false),
        ];
    }

    /**
     * @param  array<string, string|array<string, mixed>>  $types
     * @return array<string, mixed>
     */
    private static function model(string $class, array $types): array
    {
        /** @var Model $model */
        $model = new $class;
        self::assertTyped($class, array_diff($model->getFillable(), $model->getHidden()), $types);
        $exposed = array_intersect($model->getHidden(), array_keys($types));
        if ($exposed !== []) {
            throw new LogicException("{$class} hides: ".implode(', ', $exposed));
        }

        return [
            // A newly created record omits columns that were left to their database default.
            'description' => 'Relations and counts appear only where the endpoint loads them.',
            ...self::object(['id' => 'integer', ...$types], ['id']),
        ];
    }

    /**
     * @param  array<string, string|array<string, mixed>>  $types
     * @return array<string, mixed>
     */
    private static function formatted(string $class, string $method, array $types): array
    {
        $keys = ResponseReader::returnedKeys($class, $method);
        self::assertTyped("{$class}::{$method}", $keys, $types);
        self::assertTyped("the documentation of {$class}::{$method}", array_keys($types), array_flip($keys));

        return self::object($types);
    }

    /**
     * @param  array<string>  $fields
     * @param  array<string, mixed>  $types
     */
    private static function assertTyped(string $source, array $fields, array $types): void
    {
        $missing = array_diff($fields, array_keys($types));
        if ($missing !== []) {
            throw new LogicException("Update CoreSchemas. Unmatched fields in {$source}: ".implode(', ', $missing));
        }
    }

    /**
     * @param  array<string, string|array<string, mixed>>  $types
     * @param  list<string>|null  $required  all properties when null
     * @return array<string, mixed>
     */
    private static function object(array $types, ?array $required = null): array
    {
        $required ??= array_keys($types);

        return [
            'type' => 'object',
            ...($required === [] ? [] : ['required' => $required]),
            'properties' => array_map(self::type(...), $types),
        ];
    }

    /**
     * @param  string|array<string, mixed>  $type
     * @return array<string, mixed>
     */
    private static function type(string|array $type): array
    {
        if (is_array($type)) {
            return $type;
        }
        if (str_ends_with($type, '?')) {
            $inner = self::type(substr($type, 0, -1));

            // OpenAPI 3.0 ignores anything placed beside a $ref.
            return isset($inner['$ref']) ? ['nullable' => true, 'allOf' => [$inner]] : [...$inner, 'nullable' => true];
        }

        return match (true) {
            str_starts_with($type, '[') => ['type' => 'array', 'items' => self::type(substr($type, 1, -1))],
            str_starts_with($type, '#') => self::ref(substr($type, 1)),
            $type === 'date-time' => ['type' => 'string', 'format' => 'date-time'],
            default => ['type' => $type],
        };
    }

    /** @return array{'$ref': string} */
    private static function ref(string $name): array
    {
        return ['$ref' => "#/components/schemas/{$name}"];
    }

    /**
     * @param  array<string, mixed>  $schema
     * @return array<string, mixed>
     */
    private static function json(array $schema, bool $required = true): array
    {
        return ['required' => $required, 'content' => ['application/json' => ['schema' => $schema]]];
    }
}
