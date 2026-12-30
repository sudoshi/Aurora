<?php

namespace App\Services\Genomics;

use Generator;
use RuntimeException;

/**
 * Reads gzipped ClinVar files in small pieces, and throws unless the
 * whole file is present and intact. PHP's gzgets() ends quietly on a damaged file,
 * which would make a partial download look complete.
 */
class ClinVarVcfReader
{
    private const CHUNK_BYTES = 65536;

    private const MAX_LINE_BYTES = 4194304;

    /**
     * @return Generator<int, list<string>> the columns of each data row
     *
     * @throws RuntimeException possibly after rows were yielded, so callers must be able to undo them
     */
    public function rows(string $path, string $build): Generator
    {
        $columns = 0;

        foreach ($this->lines($path) as $line) {
            if (str_starts_with($line, '##')) {
                if (str_starts_with($line, '##reference=') && ! str_contains($line, $build)) {
                    throw new RuntimeException("The ClinVar file is not for {$build}.");
                }

                continue;
            }
            if (str_starts_with($line, "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO")) {
                $columns = substr_count($line, "\t") + 1;

                continue;
            }

            $fields = explode("\t", $line);
            if ($columns === 0 || count($fields) !== $columns || ! ctype_digit($fields[1])) {
                throw new RuntimeException('The ClinVar file is not a valid VCF.');
            }

            yield $fields;
        }
    }

    /**
     * ClinVar's title for each variant of one build, from variant_summary.txt.gz.
     *
     * @return Generator<int, array{string, string}> variation id and title
     */
    public function names(string $path, string $build): Generator
    {
        $at = null;

        foreach ($this->lines($path) as $line) {
            $fields = explode("\t", $line);
            if ($at === null) {
                $fields[0] = ltrim($fields[0], '#');
                $at = array_flip($fields);
                if (! isset($at['Name'], $at['Assembly'], $at['VariationID'])) {
                    throw new RuntimeException('The ClinVar summary file has no variant names.');
                }

                continue;
            }
            if (count($fields) !== count($at)) {
                throw new RuntimeException('The ClinVar summary file has a damaged row.');
            }
            if ($fields[$at['Assembly']] === $build) {
                yield [$fields[$at['VariationID']], $fields[$at['Name']]];
            }
        }
    }

    /** @return Generator<int, string> */
    private function lines(string $path): Generator
    {
        $file = fopen($path, 'rb');
        if ($file === false) {
            throw new RuntimeException('The ClinVar file could not be opened.');
        }

        try {
            $pending = '';
            foreach ($this->decompress($file) as $text) {
                $lines = explode("\n", $pending.$text);
                $pending = array_pop($lines);
                if (strlen($pending) > self::MAX_LINE_BYTES) {
                    throw new RuntimeException('The ClinVar file has an unreasonably long line.');
                }
                foreach ($lines as $line) {
                    $line = rtrim($line, "\r");
                    if ($line !== '') {
                        yield $line;
                    }
                }
            }
            if ($pending !== '') {
                throw new RuntimeException('The ClinVar file ends in the middle of a line.');
            }
        } finally {
            fclose($file);
        }
    }

    /**
     * ClinVar files are block-compressed: many gzip members, closed by an empty one.
     *
     * @param  resource  $file
     * @return Generator<int, string>
     */
    private function decompress($file): Generator
    {
        $context = inflate_init(ZLIB_ENCODING_GZIP);
        $members = 0;
        $memberIsOpen = false;
        $memberHasData = false;

        while (($chunk = fread($file, self::CHUNK_BYTES)) !== false && $chunk !== '') {
            while ($chunk !== '') {
                $readBefore = inflate_get_read_len($context);
                $text = @inflate_add($context, $chunk);
                if ($text === false) {
                    throw new RuntimeException('The ClinVar file is damaged or is not a gzip file.');
                }

                $memberIsOpen = true;
                $memberHasData = $memberHasData || $text !== '';
                if ($text !== '') {
                    yield $text;
                }

                if (inflate_get_status($context) !== ZLIB_STREAM_END) {
                    break;
                }

                $chunk = substr($chunk, inflate_get_read_len($context) - $readBefore);
                $members++;
                $lastMemberHadData = $memberHasData;
                $memberIsOpen = $memberHasData = false;
                $context = inflate_init(ZLIB_ENCODING_GZIP);
            }
        }

        if ($members === 0 || $memberIsOpen || ($members > 1 && $lastMemberHadData)) {
            throw new RuntimeException('The ClinVar file is incomplete.');
        }
    }
}
