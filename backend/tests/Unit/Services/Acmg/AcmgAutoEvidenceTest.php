<?php

use App\Models\Clinical\ClinVarVariant;
use App\Models\Clinical\GenomicVariant;
use App\Services\Genomics\Acmg\AcmgAutoEvidence;
use App\Services\Genomics\Acmg\GeneSpecificationResolver;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(fn () => $this->auto = new AcmgAutoEvidence(new GeneSpecificationResolver));

it('proposes BA1 for common variants', function () {
    $c = $this->auto->fromFrequency('ACMGTESTGENE', 0.08);
    expect(collect($c)->pluck('code'))->toContain('BA1');
});

it('proposes BS1 between the BS1 and BA1 thresholds', function () {
    $c = $this->auto->fromFrequency('ACMGTESTGENE', 0.02);
    $codes = collect($c)->pluck('code');
    expect($codes)->toContain('BS1');
    expect($codes)->not->toContain('BA1');
});

it('proposes PM2_Supporting for absent/rare variants', function () {
    $c = $this->auto->fromFrequency('ACMGTESTGENE', 0.0);
    $pm2 = collect($c)->firstWhere('code', 'PM2');
    expect($pm2)->not->toBeNull();
    expect($pm2['strength'])->toBe('supporting');
    expect($pm2['data_source'])->toBe('auto:gnomad');
});

it('maps REVEL to calibrated PP3 strengths (Pejaver 2022)', function () {
    expect(collect($this->auto->fromInSilico(0.95))->firstWhere('code', 'PP3')['strength'])->toBe('strong');
    expect(collect($this->auto->fromInSilico(0.80))->firstWhere('code', 'PP3')['strength'])->toBe('moderate');
    expect(collect($this->auto->fromInSilico(0.70))->firstWhere('code', 'PP3')['strength'])->toBe('supporting');
});

it('maps REVEL to calibrated BP4 strengths', function () {
    expect(collect($this->auto->fromInSilico(0.01))->firstWhere('code', 'BP4')['strength'])->toBe('strong');
    expect(collect($this->auto->fromInSilico(0.10))->firstWhere('code', 'BP4')['strength'])->toBe('moderate');
    expect(collect($this->auto->fromInSilico(0.25))->firstWhere('code', 'BP4')['strength'])->toBe('supporting');
});

it('proposes nothing in-silico for the intermediate gray zone', function () {
    expect($this->auto->fromInSilico(0.45))->toBe([]);
});

it('proposes PS1 for the same amino-acid change as a known pathogenic ClinVar variant', function () {
    ClinVarVariant::create([
        'chromosome' => '17', 'position' => 43000000, 'reference_allele' => 'G', 'alternate_allele' => 'A',
        'gene_symbol' => 'TP53', 'hgvs' => 'NP_000537.3:p.Arg175His', 'is_pathogenic' => true,
        'clinical_significance' => 'Pathogenic',
    ]);

    $c = $this->auto->fromClinVar('TP53', 'p.Arg175His');
    expect(collect($c)->firstWhere('code', 'PS1'))->not->toBeNull();
});

it('proposes PM5 for a novel change at a residue with a different known pathogenic missense', function () {
    ClinVarVariant::create([
        'chromosome' => '17', 'position' => 43000000, 'reference_allele' => 'G', 'alternate_allele' => 'T',
        'gene_symbol' => 'TP53', 'hgvs' => 'NP_000537.3:p.Arg175Leu', 'is_pathogenic' => true,
        'clinical_significance' => 'Pathogenic',
    ]);

    $c = $this->auto->fromClinVar('TP53', 'p.Arg175His');
    $codes = collect($c)->pluck('code');
    expect($codes)->toContain('PM5');
    expect($codes)->not->toContain('PS1');
});

it('matches a ClinVar variant stored in the parenthesized predicted-consequence form', function () {
    ClinVarVariant::create([
        'chromosome' => '17', 'position' => 43000000, 'reference_allele' => 'G', 'alternate_allele' => 'A',
        'gene_symbol' => 'TP53', 'hgvs' => 'NP_000537.3:p.(Arg175His)', 'is_pathogenic' => true,
        'clinical_significance' => 'Pathogenic',
    ]);

    $c = $this->auto->fromClinVar('TP53', 'p.Arg175His');
    expect(collect($c)->firstWhere('code', 'PS1'))->not->toBeNull();
});

it('proposes nothing from ClinVar when the residue is unseen or the change is not missense', function () {
    expect($this->auto->fromClinVar('TP53', 'p.Arg175His'))->toBe([]);
    expect($this->auto->fromClinVar('TP53', 'c.524G>A'))->toBe([]);
});

it('does not let a variant support itself as PS1', function (array $variant, bool $supported) {
    ClinVarVariant::create([
        'chromosome' => '17', 'position' => 7675088, 'reference_allele' => 'C', 'alternate_allele' => 'T', 'genome_build' => 'GRCh38',
        'gene_symbol' => 'TP53', 'hgvs' => 'NP_000537.3:p.Arg175His', 'is_pathogenic' => true, 'clinical_significance' => 'Pathogenic',
    ]);
    $own = new GenomicVariant(['position' => 7675088, 'ref_allele' => 'C', 'alt_allele' => 'T', 'genome_build' => 'GRCh38', ...$variant]);

    expect(collect($this->auto->fromClinVar('TP53', 'p.Arg175His', $own))->pluck('code')->all())->toBe($supported ? ['PS1'] : []);
})->with([
    'the same change' => [[], false],
    'the same change in another build' => [['position' => 7578406, 'genome_build' => 'GRCh37'], false],
    'no alleles recorded' => [['ref_allele' => null, 'alt_allele' => null], false],
    'another nucleotide change' => [['ref_allele' => 'CG', 'alt_allele' => 'AT'], true],
    'another place in the codon' => [['position' => 7675089], true],
]);
