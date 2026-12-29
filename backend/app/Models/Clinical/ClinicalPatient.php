<?php

namespace App\Models\Clinical;

use App\Models\CaseDiscussion;
use App\Models\Decision;
use App\Models\DiagnosticOdyssey;
use App\Models\FollowUp;
use App\Models\PatientFlag;
use App\Models\PatientTask;
use Database\Factories\Clinical\ClinicalPatientFactory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class ClinicalPatient extends Model
{
    use HasFactory;

    protected $table = 'patients';

    protected static function newFactory()
    {
        return ClinicalPatientFactory::new();
    }

    protected $guarded = [];

    protected $appends = ['category'];

    protected function casts(): array
    {
        return [
            'date_of_birth' => 'date',
            'deceased_at' => 'datetime',
        ];
    }

    /**
     * Curated patient roster: hide bulk imaging-cohort records (TCIA) that are
     * DICOM-derived and carry no clinical context. They remain in the database
     * and reachable by id (imaging views, cases), just not listed/counted in
     * the roster. Null source_type (manually-created patients) stays visible.
     */
    public function scopeRosterVisible(Builder $query): Builder
    {
        return $query->where(function (Builder $q) {
            $q->where('source_type', '!=', 'tcia')->orWhereNull('source_type');
        });
    }

    /**
     * Derive patient category from conditions.
     */
    public function getCategoryAttribute(): string
    {
        $conditions = $this->relationLoaded('conditions')
            ? $this->conditions->pluck('concept_name')->implode(' ')
            : $this->conditions()->pluck('concept_name')->implode(' ');

        $text = strtolower($conditions);

        // Oncology keywords
        $oncoTerms = ['carcinoma', 'adenocarcinoma', 'lymphoma', 'leukemia', 'melanoma',
            'sarcoma', 'myeloma', 'tumor', 'tumour', 'neoplasm', 'metastasis', 'metastases',
            'metastatic', 'cancer', 'oncolog', 'chemo', 'mastectomy', 'lumpectomy'];

        foreach ($oncoTerms as $term) {
            if (str_contains($text, $term)) {
                return 'oncology';
            }
        }

        // Rare disease keywords — specific named conditions, not generic terms like "syndrome"
        $rareTerms = ['hereditary', 'von hippel', 'tuberous sclerosis',
            'erdheim', 'vexas', 'apeced', 'autoimmune polyendocrine', 'amyloidosis',
            'telangiectasia', 'hemangioblastoma', 'myelodysplastic', 'west syndrome',
            'mucocutaneous candidiasis', 'hypoparathyroidism'];

        foreach ($rareTerms as $term) {
            if (str_contains($text, $term)) {
                return 'rare_disease';
            }
        }

        // Surgical keywords
        $surgTerms = ['stenosis', 'bypass', 'cabg', 'stent', 'valve replacement',
            'transplant', 'resection', 'arthroplasty', 'surgical', 'post-op',
            'status post'];

        foreach ($surgTerms as $term) {
            if (str_contains($text, $term)) {
                return 'surgical';
            }
        }

        return 'complex_medical';
    }

    /** @return HasMany<PatientIdentifier, $this> */
    public function identifiers(): HasMany
    {
        return $this->hasMany(PatientIdentifier::class, 'patient_id');
    }

    /** @return HasMany<Condition, $this> */
    public function conditions(): HasMany
    {
        return $this->hasMany(Condition::class, 'patient_id');
    }

    /** @return HasMany<Medication, $this> */
    public function medications(): HasMany
    {
        return $this->hasMany(Medication::class, 'patient_id');
    }

    /** @return HasMany<Procedure, $this> */
    public function procedures(): HasMany
    {
        return $this->hasMany(Procedure::class, 'patient_id');
    }

    /** @return HasMany<Measurement, $this> */
    public function measurements(): HasMany
    {
        return $this->hasMany(Measurement::class, 'patient_id');
    }

    /** @return HasMany<Observation, $this> */
    public function observations(): HasMany
    {
        return $this->hasMany(Observation::class, 'patient_id');
    }

    /** @return HasMany<Visit, $this> */
    public function visits(): HasMany
    {
        return $this->hasMany(Visit::class, 'patient_id');
    }

    /** @return HasMany<ClinicalNote, $this> */
    public function clinicalNotes(): HasMany
    {
        return $this->hasMany(ClinicalNote::class, 'patient_id');
    }

    /** @return HasMany<ImagingStudy, $this> */
    public function imagingStudies(): HasMany
    {
        return $this->hasMany(ImagingStudy::class, 'patient_id');
    }

    /** @return HasMany<GenomicVariant, $this> */
    public function genomicVariants(): HasMany
    {
        return $this->hasMany(GenomicVariant::class, 'patient_id');
    }

    /** @return HasMany<ConditionEra, $this> */
    public function conditionEras(): HasMany
    {
        return $this->hasMany(ConditionEra::class, 'patient_id');
    }

    /** @return HasMany<DrugEra, $this> */
    public function drugEras(): HasMany
    {
        return $this->hasMany(DrugEra::class, 'patient_id');
    }

    /** @return HasOne<PatientEmbedding, $this> */
    public function embedding(): HasOne
    {
        return $this->hasOne(PatientEmbedding::class, 'patient_id');
    }

    /** @return HasMany<PatientFlag, $this> */
    public function flags(): HasMany
    {
        return $this->hasMany(PatientFlag::class, 'patient_id');
    }

    /** @return HasMany<PatientTask, $this> */
    public function tasks(): HasMany
    {
        return $this->hasMany(PatientTask::class, 'patient_id');
    }

    /** @return HasMany<Decision, $this> */
    public function decisions(): HasMany
    {
        return $this->hasMany(Decision::class, 'patient_id');
    }

    /** @return HasMany<FollowUp, $this> */
    public function followUps(): HasMany
    {
        return $this->hasMany(FollowUp::class, 'patient_id');
    }

    /** @return HasMany<CaseDiscussion, $this> */
    public function discussions(): HasMany
    {
        return $this->hasMany(CaseDiscussion::class, 'patient_id');
    }

    /** @return HasMany<DiagnosticOdyssey, $this> */
    public function odysseys(): HasMany
    {
        return $this->hasMany(DiagnosticOdyssey::class, 'patient_id');
    }

    /** @return HasOne<PatientFingerprint, $this> */
    public function fingerprint(): HasOne
    {
        return $this->hasOne(PatientFingerprint::class, 'patient_id');
    }

    /** @return HasOne<OutcomeTrajectory, $this> */
    public function outcomeTrajectory(): HasOne
    {
        return $this->hasOne(OutcomeTrajectory::class, 'patient_id');
    }
}
