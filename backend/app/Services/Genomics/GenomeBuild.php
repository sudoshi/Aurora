<?php

namespace App\Services\Genomics;

/**
 * Coordinates only mean something together with their assembly. The two
 * supported builds are stored under one canonical name each, and a build that
 * cannot be identified stays null: it is never assumed.
 */
final class GenomeBuild
{
    public const ACCEPTED = ['GRCh38', 'GRCh37', 'hg38', 'hg19'];

    /**
     * NCBI RefSeq version per chromosome: [accession, GRCh37 version, GRCh38
     * version, GRCh37 length, GRCh38 length]. Source: NCBI assembly reports
     * GCF_000001405.25 and GCF_000001405.40.
     */
    private const CHROMOSOMES = [
        '1' => ['NC_000001', 10, 11, 249250621, 248956422],
        '2' => ['NC_000002', 11, 12, 243199373, 242193529],
        '3' => ['NC_000003', 11, 12, 198022430, 198295559],
        '4' => ['NC_000004', 11, 12, 191154276, 190214555],
        '5' => ['NC_000005', 9, 10, 180915260, 181538259],
        '6' => ['NC_000006', 11, 12, 171115067, 170805979],
        '7' => ['NC_000007', 13, 14, 159138663, 159345973],
        '8' => ['NC_000008', 10, 11, 146364022, 145138636],
        '9' => ['NC_000009', 11, 12, 141213431, 138394717],
        '10' => ['NC_000010', 10, 11, 135534747, 133797422],
        '11' => ['NC_000011', 9, 10, 135006516, 135086622],
        '12' => ['NC_000012', 11, 12, 133851895, 133275309],
        '13' => ['NC_000013', 10, 11, 115169878, 114364328],
        '14' => ['NC_000014', 8, 9, 107349540, 107043718],
        '15' => ['NC_000015', 9, 10, 102531392, 101991189],
        '16' => ['NC_000016', 9, 10, 90354753, 90338345],
        '17' => ['NC_000017', 10, 11, 81195210, 83257441],
        '18' => ['NC_000018', 9, 10, 78077248, 80373285],
        '19' => ['NC_000019', 9, 10, 59128983, 58617616],
        '20' => ['NC_000020', 10, 11, 63025520, 64444167],
        '21' => ['NC_000021', 8, 9, 48129895, 46709983],
        '22' => ['NC_000022', 10, 11, 51304566, 50818468],
        'X' => ['NC_000023', 10, 11, 155270560, 156040895],
        'Y' => ['NC_000024', 9, 10, 59373566, 57227415],
    ];

    public static function normalize(?string $build): ?string
    {
        return match (strtolower(trim((string) $build))) {
            'grch38', 'hg38', '38' => 'GRCh38',
            'grch37', 'hg19', '37' => 'GRCh37',
            default => null,
        };
    }

    /** @return array{chromosome: string, build: string|null}|null null when not a supported chromosome sequence */
    public static function fromRefSeq(string $accession): ?array
    {
        [$base, $version] = array_pad(explode('.', trim($accession), 2), 2, '');

        // The mitochondrial reference is the same sequence in both builds.
        if ($base === 'NC_012920') {
            return ['chromosome' => 'MT', 'build' => null];
        }

        foreach (self::CHROMOSOMES as $chromosome => [$known, $v37, $v38]) {
            if ($base === $known) {
                return match ($version) {
                    (string) $v37 => ['chromosome' => (string) $chromosome, 'build' => 'GRCh37'],
                    (string) $v38 => ['chromosome' => (string) $chromosome, 'build' => 'GRCh38'],
                    default => null,
                };
            }
        }

        return null;
    }

    public static function refSeq(?string $build, ?string $chromosome): ?string
    {
        $entry = self::CHROMOSOMES[(string) $chromosome] ?? null;

        return match (true) {
            $entry === null => null,
            $build === 'GRCh37' => "{$entry[0]}.{$entry[1]}",
            $build === 'GRCh38' => "{$entry[0]}.{$entry[2]}",
            default => null,
        };
    }

    public static function fromContigLength(string $chromosome, int $length): ?string
    {
        $entry = self::CHROMOSOMES[$chromosome] ?? null;

        return match (true) {
            $entry === null => null,
            $entry[3] === $length => 'GRCh37',
            $entry[4] === $length => 'GRCh38',
            default => null,
        };
    }
}
