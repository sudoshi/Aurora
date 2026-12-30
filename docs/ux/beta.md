# Desktop interaction and accessibility checks

Use the [synthetic beta walkthrough](../testing/beta.md) with an assigned test account and fictional records. Record the build, role, browser and version, OS, assistive technology, resolution, scaling, zoom and theme. See the [desktop system](desktop-design.md) for the design choices and the [verification record](../testing/desktop-interface.md) for measured results.

## Review conditions

Use a 1280 × 800 laptop and a larger monitor. Repeat the record and decision flows on a 1920 × 1080 display at 200% browser zoom. The effective area is approximately 960 × 540 CSS pixels. Repeat with the navigation expanded and collapsed, Abby open, each theme selected, one OS high-contrast palette and reduced motion. Use a keyboard alone for one pass and a screen reader for another.

The beta interface uses English. Preserve machine-readable codes, units and identifiers. Translation requires a terminology review and a policy for dates, numbers, units, exports and writing direction.

## Task-based review

Give the tester the task in the first column. Keep the expected result in the second column with the facilitator to avoid coaching. Use only fictional cases. Ask the tester to describe who the record belongs to, what state it is in and what will happen next before a consequential action.

| Task | What the reviewer should observe |
|---|---|
| Sign in with an assigned first-use account | The password-change dialog holds focus and cannot be dismissed. Incorrect entries are explained. No dashboard flashes behind it in the synthetic beta. |
| Find an urgent question, open its record and return | Urgency is written out. The list distinguishes filtered results, short lists, empty results and failed requests. The user can find the rest of the worklist. |
| Find a patient with a similar name to another patient | Compare the Aurora IDs in search, then check the MRN and available date of birth in the record. Start another query before the first one returns. An earlier match must never open as a result of the new query. |
| Switch between two records during an interruption | The new record begins with its own identifiers. Check selections, notes, timeline, team panel and any open drafts for information left from the other record. Stop if context is ambiguous. |
| Change the patient on a disposable test case | Start typing, then try to save without choosing a match. Select a second, similar name. Read both identifiers and explain what stays with the case. Cancel and verify the original link. Save a reviewed change and verify the new identity after reloading. |
| Prepare a synthetic report for upload and identify a teammate to invite | Before either action, identify the case and patient from the dialog alone. Check the selected filename, size and teammate. Cancel each dialog with Escape. Verify that focus returns to the opener and neither the document list nor the team changes. |
| Inspect a busy record and a partially loaded history | Read a chart as a table. Use the period control and select nearby timeline events by keyboard. A partial-history notice remains until the remaining data loads. Confirm dates, units, flagged values and totals. Check the domain export against the full fixture. |
| Work on a shared session as a member and as an observer | With multiple cases and none presenting, choose the case explicitly. Verify the linked patient, then type a proposal. The case stays fixed until cancellation or submission. Check that a new draft is empty and observers cannot propose, edit, vote or set the outcome. An inaccessible case must not reveal details. |
| Vote, then cancel a proposed final outcome | The user distinguishes a personal vote from the board's decision. Confirm the patient and recommendation again. Cancelling leaves the outcome unchanged and returns focus. A change during review calls for a fresh check. A deferral stays open. |
| Review an example study, an unavailable study and a stored study | The viewer identifies the study. The example clearly says it belongs to a different person. For unavailable images, the user can distinguish a missing image from a negative finding. No app controls cover image pixels. |
| Review a proposed link between studies and a different record | Identify the current patient for each study. Select a deliberately incorrect destination, read the identifiers and consequence beside Link, then cancel. Verify no study moved. Repeat with browser zoom and a screen reader. |
| Review incomplete evidence | Check treatment start markers with unknown end dates, unclassified variants, a missing sample, absent phenotypes, a partial similarity score and a failed AI request. Ask what is unknown and what still needs review. |
| Start an outcome assessment and a Phenopacket import | Identify the patient beside each action. Replace the fictional file before the first read finishes. Check the current text and destination. Cancel each task and verify that nothing was saved. |
| Open the assistant, a long help dialog and a nested task dialog | The reading area stays usable. Tab and Shift+Tab stay in the active modal. Page Down scrolls long content. Escape closes one dismissible layer at a time. Focus returns to the opener. |
| Check an unread notification while disconnected | The workspace exposes the update state. The tester can identify the last known information and recheck after reconnection. External delivery remains disabled in the synthetic beta. |
| Change a preference and inspect an administration page | Saved choices persist. A restricted user cannot reach privileged actions through the rail, search, handbook or a direct link. Permission columns can be followed in the scroll region. |

## Accessibility pass

- Start with the skip link. Confirm that the focused control is visible above sticky areas, inside scroll regions and after closing overlays. Check the top bar, left navigation, first and last rows and long forms.
- Use arrow keys in tabs, the search suggestions and the record period control. Verify selected states with shadows removed. Read numerical values, units, patient identity, errors and status changes using a screen reader. Confirm column headers are announced for native tables.
- Check long names, long machine identifiers, multiple simultaneous alerts and missing demographics. A number or unit must not become associated with the wrong label when space narrows.
- Use the application's visible retry control for recoverable failures. Verify that a failed submission does not imply success or repeat an irreversible operation.

## Capture and triage

For each task record independent completion, assistance, time, hesitation, errors, near misses, recovery and the participant's interpretation. Capture the exact interaction sequence and synthetic fixture ID. Exclude credentials, tokens and personal information. Stop the exercise if the wrong patient, a hidden warning, an irreversible action without review or inaccessible critical information could change the outcome. Resolve the finding and repeat the affected tasks with representative users.

The [automated sweep](../../e2e/tests/accessibility.spec.ts) covers 80 paths and query states in each of two themes and two desktop viewports. It checks frame bounds, selected tabs, status text, browser and API errors, and axe rules tagged through WCAG 2.2 A/AA. [Keyboard scenarios](../../e2e/tests/clinical-interface.spec.ts) exercise overlays, shortcuts, chart controls, zoom-equivalent layout and system colors. Automated checks cannot establish comprehension, clinical suitability or screen-reader usability.
