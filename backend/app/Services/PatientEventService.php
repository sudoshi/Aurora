<?php

namespace App\Services;

use App\Models\Clinical\Condition;
use App\Models\Clinical\Measurement;
use App\Models\Clinical\Medication;
use App\Models\Clinical\Observation;
use App\Models\Clinical\Procedure;
use App\Models\Clinical\Visit;
use App\Services\Adapters\ManualAdapter;
use Generator;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * The dated clinical events of one patient: in pages, or all of them for the CSV export.
 *
 * Both use the same order: newest first, events without a date last, then the highest id.
 */
class PatientEventService
{
    /** Event domains and the profile section that holds them, in profile order. */
    public const SECTIONS = [
        'condition' => 'conditions',
        'medication' => 'medications',
        'procedure' => 'procedures',
        'measurement' => 'measurements',
        'observation' => 'observations',
        'visit' => 'visits',
    ];

    public const MAX_LIMIT = 500;

    public const CSV_HEADER = ['domain', 'concept_code', 'concept_name', 'start_date', 'end_date', 'value', 'unit'];

    private const VALUE = 'coalesce(value_text, trim_scale(value_numeric)::text)';

    /**
     * SQL for the exported columns. The result must equal ManualAdapter's normalized rows.
     *
     * @var array<string, array{model: class-string<Model>, name: string, start: string, code?: string, end?: string, value?: string, unit?: string}>
     */
    private const SOURCES = [
        'condition' => ['model' => Condition::class, 'code' => 'concept_code', 'name' => 'concept_name', 'start' => 'onset_date', 'end' => 'resolution_date'],
        'medication' => ['model' => Medication::class, 'code' => 'concept_code', 'name' => 'drug_name', 'start' => 'coalesce(start_date, created_at)', 'end' => 'end_date'],
        'procedure' => ['model' => Procedure::class, 'code' => 'concept_code', 'name' => 'procedure_name', 'start' => 'performed_date'],
        'measurement' => ['model' => Measurement::class, 'code' => 'concept_code', 'name' => 'measurement_name', 'start' => 'measured_at', 'value' => self::VALUE, 'unit' => 'unit'],
        'observation' => ['model' => Observation::class, 'code' => 'concept_code', 'name' => 'observation_name', 'start' => 'observed_at', 'value' => self::VALUE],
        'visit' => ['model' => Visit::class, 'name' => 'visit_type', 'start' => 'admission_date', 'end' => 'discharge_date'],
    ];

    public function __construct(private readonly ManualAdapter $records = new ManualAdapter) {}

    /**
     * One page of a domain. The cursor continues after the last event of the previous page, so
     * events added in the meantime neither repeat nor shift the following pages.
     *
     * @return array{data: list<array<string, mixed>>, meta: array{total: int, has_more: bool, next_cursor: string|null}}
     *
     * @throws ValidationException When the cursor was not issued for this patient and domain.
     */
    public function page(string $patientId, string $domain, int $limit, ?string $cursor = null): array
    {
        $source = self::SOURCES[$domain];
        $start = "({$source['start']})::timestamp";
        $query = $source['model']::query()->where('patient_id', $patientId);
        $total = $query->count();

        if ($cursor !== null) {
            [$date, $id] = $this->decodeCursor($cursor, $patientId, $domain);
            $query->whereRaw(
                $date === null
                    ? "({$start} is null and id < ?)"
                    : "({$start} < ? or ({$start} = ? and id < ?) or {$start} is null)",
                $date === null ? [$id] : [$date, $date, $id],
            );
        }

        $rows = $query->select('*')->selectRaw("{$start}::text as event_start")
            ->orderByRaw("{$start} desc nulls last")->orderByDesc('id')
            ->limit($limit + 1)
            ->get();
        $page = $rows->take($limit);
        $last = $rows->count() > $limit ? $page->last() : null;

        return [
            'data' => $this->records->normalizeEvents(self::SECTIONS[$domain], $page->toArray()),
            'meta' => [
                'total' => $total,
                'has_more' => $last !== null,
                'next_cursor' => $last === null ? null : $this->encodeCursor($last, $patientId, $domain),
            ],
        ];
    }

    /**
     * Every event as CSV cells, for one domain or for all.
     *
     * A single statement reads all rows, so the export is one consistent snapshot. It has
     * finished when this method returns: a database error cannot leave a file that is cut short.
     *
     * @return Generator<int, list<string>>
     */
    public function export(string $patientId, ?string $domain = null): Generator
    {
        $events = null;
        foreach ($domain === null ? array_keys(self::SOURCES) : [$domain] as $position => $name) {
            $select = $this->exportQuery($patientId, $name, $position);
            $events = $events === null ? $select : $events->unionAll($select);
        }

        $rows = DB::query()->fromSub($events, 'events')
            ->orderByRaw('start_date desc nulls last')->orderBy('position')->orderByDesc('id')
            ->cursor()->getIterator();
        $rows->valid();

        return $this->csvCells($rows);
    }

    private function exportQuery(string $patientId, string $domain, int $position): Builder
    {
        $source = self::SOURCES[$domain];
        $column = fn (string $key): string => $source[$key] ?? 'null';

        return $source['model']::query()->where('patient_id', $patientId)->toBase()->selectRaw(
            "? as domain, {$column('code')}::text as concept_code, {$source['name']}::text as concept_name,"
            ." ({$source['start']})::timestamp as start_date, {$column('end')}::timestamp as end_date,"
            ." {$column('value')} as value, {$column('unit')}::text as unit, ?::int as position, id",
            [$domain, $position],
        );
    }

    /** @return Generator<int, list<string>> */
    private function csvCells(iterable $rows): Generator
    {
        $date = fn (?string $value): string => $value === null ? '' : (string) Carbon::parse($value)->toJSON();

        foreach ($rows as $row) {
            yield [
                $row->domain,
                $this->plainText($row->concept_code),
                $this->plainText($row->concept_name),
                $date($row->start_date),
                $date($row->end_date),
                $this->plainText($row->value),
                $this->plainText($row->unit),
            ];
        }
    }

    /**
     * A spreadsheet runs a cell that starts like a formula. A leading apostrophe makes it text.
     * Numbers stay as they are, so a negative result remains a number.
     */
    private function plainText(?string $value): string
    {
        $value ??= '';

        return ! is_numeric($value) && preg_match('/^\s*[=+\-@＝＋－＠]|^[\t\r\n]/u', $value) === 1 ? "'{$value}" : $value;
    }

    /** Encrypted, because it holds a clinical date and URLs end up in access logs. */
    private function encodeCursor(Model $event, string $patientId, string $domain): string
    {
        return Crypt::encryptString((string) json_encode([
            'events', $patientId, $domain, $event->getAttribute('event_start'), $event->getKey(),
        ]));
    }

    /** @return array{string|null, int} Date and id of the last event on the previous page. */
    private function decodeCursor(string $cursor, string $patientId, string $domain): array
    {
        try {
            $parts = json_decode(Crypt::decryptString($cursor), true);
        } catch (DecryptException) {
            $parts = null;
        }

        if (! is_array($parts) || count($parts) !== 5 || array_slice($parts, 0, 3) !== ['events', $patientId, $domain]) {
            throw ValidationException::withMessages(['cursor' => 'The cursor is not valid for this patient and domain.']);
        }

        return [$parts[3], $parts[4]];
    }
}
