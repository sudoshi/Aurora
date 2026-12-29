<?php

namespace Tests\openapi;

use Knuckles\Camel\Extraction\ExtractedEndpointData;
use Knuckles\Scribe\Extracting\Strategies\GetFromInlineValidatorBase;
use PhpParser\Node\Stmt;
use PhpParser\Node\Stmt\ClassMethod;
use PhpParser\Node\Stmt\TryCatch;

/** Reads $request->validate() rules, including inside try blocks, which Scribe skips. */
abstract class InlineRules extends GetFromInlineValidatorBase
{
    public function lookForInlineValidationRules(ClassMethod $methodAst): array
    {
        $flat = clone $methodAst;
        $flat->stmts = $this->flatten($methodAst->stmts ?? []);

        return parent::lookForInlineValidationRules($flat);
    }

    protected function readsQuery(ExtractedEndpointData $endpointData): bool
    {
        return in_array('GET', $endpointData->httpMethods, true);
    }

    /**
     * @param  array<Stmt>  $statements
     * @return list<Stmt>
     */
    private function flatten(array $statements): array
    {
        $flat = [];
        foreach ($statements as $statement) {
            array_push($flat, ...($statement instanceof TryCatch ? $this->flatten($statement->stmts) : [$statement]));
        }

        return $flat;
    }
}
