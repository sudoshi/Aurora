<?php

namespace App\Services;

use App\Models\CaseTemplate;
use App\Models\ClinicalCase;
use InvalidArgumentException;

class CaseStateMachine
{
    /** @return list<string> Explicit transitions only. A stateless case has no stage controls. */
    public function nextStates(ClinicalCase $case): array
    {
        if (! $case->state || in_array($case->status, ['closed', 'archived'], true)) {
            return [];
        }

        return collect($case->template?->state_machine['transitions'] ?? [])
            ->whereStrict('from', $case->state)
            ->pluck('to')->filter(fn ($to) => is_string($to) && $to !== '')
            ->unique()->values()->all();
    }

    /** Compare the last displayed stage and the saved stage in the same write. */
    public function advance(ClinicalCase $case, string $to): ClinicalCase
    {
        if (! in_array($to, $this->nextStates($case), true)) {
            throw new InvalidArgumentException("A case cannot move from '{$case->state}' to '{$to}'.");
        }
        if (! ClinicalCase::whereKey($case->id)
            ->where('template_id', $case->template_id)
            ->where('status', $case->status)->where('state', $case->state)
            ->update(['state' => $to])) {
            throw new InvalidArgumentException('The case was moved by someone else. Reload it.');
        }

        return $case->refresh();
    }

    public function initialState(CaseTemplate $template): ?string
    {
        return $template->state_machine['initial'] ?? null;
    }

    /**
     * Null state_machine ⇒ stateless template ⇒ no constraints (always true).
     */
    public function canTransition(CaseTemplate $template, string $from, string $to): bool
    {
        $fsm = $template->state_machine;
        if (empty($fsm)) {
            return true; // genuinely stateless template ⇒ no constraints
        }
        if (empty($fsm['transitions'])) {
            return false; // stateful but no transitions defined ⇒ terminal, nothing allowed
        }

        foreach ($fsm['transitions'] as $t) {
            if (($t['from'] ?? null) === $from && ($t['to'] ?? null) === $to) {
                return true;
            }
        }

        return false;
    }
}
