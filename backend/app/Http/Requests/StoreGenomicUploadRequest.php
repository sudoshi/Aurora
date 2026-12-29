<?php

namespace App\Http\Requests;

use App\Services\Genomics\GenomeBuild;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;

class StoreGenomicUploadRequest extends FormRequest
{
    /** Matches nginx client_max_body_size (50M), in kilobytes. */
    private const MAX_FILE_KB = 51200;

    private const EXTENSIONS = ['vcf', 'maf', 'csv', 'tsv', 'txt', 'json', 'gz'];

    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'file' => ['required', 'file', 'max:'.self::MAX_FILE_KB, $this->knownExtension(...)],
            'file_format' => ['required', 'string', 'in:vcf,maf,cbio_maf,fhir_genomics,csv,tsv'],
            // Omitted or null means unknown; the parser then looks for a build in the file.
            'genome_build' => ['sometimes', 'nullable', 'string', Rule::in(GenomeBuild::ACCEPTED)],
            'sample_id' => ['sometimes', 'nullable', 'string', 'max:200'],
        ];
    }

    private function knownExtension(string $attribute, mixed $value, Closure $fail): void
    {
        if ($value instanceof UploadedFile
            && ! in_array(strtolower($value->getClientOriginalExtension()), self::EXTENSIONS, true)) {
            $fail('The file must be one of: '.implode(', ', self::EXTENSIONS).'.');
        }
    }
}
