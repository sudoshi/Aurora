# Interaction and accessibility checks

The internal beta uses English. The initial group is testing workflow and data handling in a shared English interface. Translation is deferred until the owner identifies languages, reviewers for terminology and a format policy for numbers, dates, units, exported files and right-to-left layouts. Preserve machine-readable codes and consider direction and locale separately when adding localization.

## What to check

| Interaction | Expected behavior |
|---|---|
| Keyboard | Tab reaches primary navigation, page content, tables and scroll regions. Enter or Space activates button controls. Arrow keys move through tabs and suggestions. Escape closes a dismissible overlay and restores focus. |
| Search and assistant | Ctrl+K or the search button opens the command palette. Ctrl+Shift+A or the assistant button opens Abby. Confirm an unavailable answer remains clearly identified. |
| Account and permissions | Required first-use password changes precede dashboard queries. Unsupported provider edits are disabled with an explanation. An inaccessible case does not show private details in a session. |
| Long histories | Partial-history notices describe loaded data. Fetch the next page and verify totals. CSV downloads contain the selected domain's complete snapshot. |
| Small screens | The mobile drawer opens at narrow widths. Wide tables scroll in their region. Counts and focus indicators remain readable, including on empty pages. |
| Feedback | Try loading, empty, error, retry, denied and disconnected states. A failed mutation should preserve useful input and explain what can be retried. |

## Automated and human review

The [browser sweep](../../e2e/tests/accessibility.spec.ts) checks 28 views at 1440 × 960 and 390 × 844 with reduced motion. It checks for application errors, unexpected API failures, document overflow and axe WCAG 2.1 A/AA findings. Component tests exercise keyboard interactions, focus handling and named controls. Browser checks cover actual layout and contrast.

For participant review, use a keyboard alone, a screen reader and zoom. Check the required-password dialog, empty message list, channel updates, large tables, case tabs, inline errors and mobile navigation. Include browser, device, assistive technology, viewport and exact steps in the feedback. A clean automated sweep covers only the tested states.
