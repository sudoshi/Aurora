# Aurora desktop design system

Aurora uses the Medgnosis Aetheris workstation design for synthetic case review. The design keeps three things in view during a task. The user needs to know which person or case is active, which information is available and what an action will do.

This is a desktop web application. The left navigation, tabular worklists, desktop dialogs and keyboard controls remain part of one interface. Resizing a window, docking a tool and increasing browser zoom can all reduce the reading area. Layouts respond to that available space.

- [Visual review with Medgnosis references and before-and-after screens](desktop-review.pdf)
- [Desktop review protocol](beta.md)
- [Verification and test coverage](../testing/desktop-interface.md)
- [Application handbook](../../frontend/src/content/handbook/overview.md)
- [Intended use](../../frontend/src/content/handbook/synthetic-data-and-intended-use.md)

## What came from Medgnosis

The source review used the sibling Medgnosis checkout at `8009943`, including both themes and rendered examples of the panel, patient list, patient workspace and settings with local fixtures. Paths in the first column are relative to its `apps/web/src` directory. Aurora has no runtime dependency on that checkout.

| Medgnosis reference | Interaction or visual convention | Aurora implementation |
|---|---|---|
| `styles/themes/tokens-base.css`, `tokens-dark.css`, `tokens-light.css` | Clinical Obsidian and Daylight Ceramic, single light source, raised and recessed levels, Inter and Fira Code | [Tokens](../../frontend/src/styles/tokens.css) map directly to Night and Day. Legacy Aurora names resolve to the same surfaces and semantic colors. |
| `styles/aetheris.css`, `styles/globals.css` | Raised modules and compact controls, inset fields and tracks, explicit selected states | [Shared primitives](../../frontend/src/styles/primitives.css) apply to existing panels, buttons, metrics and forms. [Common components](../../frontend/src/styles/components.css) cover tabs, tables, dialogs and feedback. |
| `components/AppShell.tsx`, `components/cockpit/ClinicalNavRail.tsx` | Persistent command bar, active destination, priority markers and status dock | [Desktop frame](../../frontend/src/styles/frame.css) gives Today, Patients and Cases direct entry. The left rail groups work, case review, evidence, reference and authorized administration. The footer shows connection state, intended use and a local clock when space permits. |
| `pages/cockpit/PanelCommandPage.tsx` | Panel summary, priority queue, drill-down and alternate representations of dense information | [Today](../../frontend/src/features/dashboard/pages/DashboardPage.tsx) connects nine counts to Aurora worklists. It uses recorded urgency, sessions, outstanding votes, tasks and longitudinal activity. There are no inferred risk scores or copied model outputs. |
| Patient cockpit and record views | Consistent identity location, grouped context, accessible evidence and team activity | [Patient identity](../../frontend/src/components/ui/PatientIdentity.tsx), record navigation, period inspection and [timeline placement](../../frontend/src/components/charts/timelineLayout.ts) support a single patient at a time. |
| `pages/LoginPage.tsx`, `stores/theme.ts` | Branded sign-in and persistent appearance preferences | Aurora keeps its mark, photograph, assigned accounts, notices and established `aurora-theme` preference. Its two named themes retain stable signal meanings. |

### Choices for clinical reading

Aurora's original flat surfaces and independent feature styles gave similar emphasis to page controls, evidence and alternate states. The rollout assigns elevation to action groups, puts data and inputs in wells, and uses explicit wording and edges to convey meaning. The most compact Medgnosis text treatments were enlarged for sustained reading. The reference's single-letter commands and additional accent palettes were left out to keep typing predictable and preserve consistent clinical cues.

| Concern observed in Aurora | Design response | What to verify |
|---|---|---|
| A large history chart pushed daily decisions and questions down the page. | Put urgent questions, meetings and outstanding votes near the top of Today. Retain the aggregate history and its table. | A reviewer can open the intended question and see which records the counts represent. |
| The original record header left the screen during a long review. | Give identifiers a short strip above the record. Put the full question immediately below it. | Changing records clears the previous patient’s details. |
| A personal vote and a final outcome could be read as equivalent choices. | Use two named groups. Repeat the patient, case and consequence in the final review. | A reviewer can cancel the second step without changing the vote or outcome. |
| A preselected agenda item could silently determine which case received a recommendation. | Ask the user to choose when there is no single current or sole case. Lock the choice when editing begins. | Switching patients cannot carry a recommendation draft into another case. |
| An unfinished patient search could leave a new case unlinked or silently remove an existing link. | Require selection or an empty search. Compare the current and proposed patient before saving a changed link. | Cancel preserves the draft. A changed source record blocks confirmation. A successful update refreshes the case header and roster. |
| Short events could overlap even though their dates differed. | Separate hit areas vertically, thin tick labels and keep a table alternative. | Neighbors remain operable and recorded dates stay accurate. |
| A missing end date implied continued treatment through the last scan. | Draw a hollow start marker. State that the end date is unknown in the chart and table. | The reviewer can distinguish an unknown end from a recorded interval. |
| A reassignment omitted the original links from the final review. | List the source studies and current links. Show the destination and consequence directly before Link. | A missing selected study blocks submission. At high zoom the destination and warning remain alongside the action. |
| A viewer event could arrive before the frame listener, or an older save could clear a newer measurement. | Register the listener as the frame mounts. Bind the pending measurements to the patient and study. Compare saved data with the current values. | An explicit mismatch in the study UID is refused. A newer edit remains available to save. Changing the patient or study clears pending values. |
| A second file selection could leave an old import ready to submit. | Clear the previous payload immediately and accept only the most recent read. Keep patient and odyssey identifiers beside Import. | An unreadable file leaves Import disabled. A late read cannot replace a manual edit. |
| An open dialog obscured the case receiving a document or a new team member. | Repeat the patient and case beside the action. Include the full filename and size in the upload summary. | Changing cases or linked patients discards an open draft. A document list for another case is withheld. |

### Color and elevation

| Token or use | Night · Obsidian | Day · Ceramic |
|---|---|---|
| Canvas / main surface | `#0b1017` / `#111822` | `#e8edf3` / `#f2f5f9` |
| Raised item / reading well | `#161f2c` / `#0a0f16` | `#f8fafd` / `#e3e9f1` |
| Primary / supporting text | `#eaf2fb` / `#b3c6db` | `#101d2e` / `#354c66` |
| Muted text / focus ring | `#9ab0c7` / `#7dd3fc` | `#435972` / `#005896` |
| Warning / critical text | `#f5b041` / `#ff8295` | `#774100` / `#a50f39` |

- Use Inter for interface text. The base is 15 px at the default browser size. Compact labels are 13–14 px. Use Fira Code with ligatures disabled for identifiers, code and measurements. Align comparable values with tabular numerals. Preserve units.
- Use a 4 px spacing scale, with intermediate gaps where needed. The radius scale is 6, 10, 13 and 16 px. Reserve pills for states, filters and compact actions.
- Use `.neo-surface` or `.panel` to group a task. The highlight is upper left and the shade is lower right. Use `.neo-surface-sm` for a smaller item within a group. Use `.neo-well` for data, controls and input. Reserve `.neo-well-deep` for a deeper track. Avoid stacking multiple full shadows in a reading area.
- Use the semantic text token for small labels. Signal glows and colored rails are supporting marks. A word, icon, selected attribute or outline must carry the state when the shadow and color disappear. Clinical domain colors distinguish record types. They do not denote severity.
- Use locally bundled variable fonts, including the smallest Unicode subsets. Serve fonts as same-origin files. The application and embedded viewer policies are unchanged. The external fonts attempted by the third-party viewer remain blocked in its policy test.
- Keep images inside the black viewer stage. Its frame, patient/study context and actions sit outside the image. Avoid filters, tints, translucent overlays and inset shadows on the image surface.

## Interaction rules

### Orientation and interruption

The 212 px left rail can collapse to 60 px. The browser retains its state. Use the shared [navigation model](../../frontend/src/config/useWorkspaceNavigation.ts) for rail links, search, reference links and administrative routes. The API remains responsible for permissions. Keep patient names and filenames out of the browser tab and the breadcrumb.

Use the first Tab stop to skip to content. Search supports Control or Command + K. Abby supports Control or Command + Shift + A. Scope keyboard commands to the active layer, including when a form, modal or forced first-use password change is open. A dock can become a dialog when remaining width would make the work area unusable. Escape closes the current dismissible layer. Return focus to the initiating control.

The command palette matches names or MRNs and shows the record type and Aurora ID. Its existing search response deliberately omits MRNs. Check the identifiers on the opened record. Discard results from earlier queries. Keep the selected result in view and avoid navigating on Enter while a replacement search is pending.

### Clinical context and actions

1. Read the active person's name with the MRN and available date of birth. The identity strip stays at the top of the reading area while it fits. An unusually tall strip returns to normal flow so it cannot obscure the work. On a change of record, reset record-specific controls, selections and overlays.
2. Where an action depends on the linked patient or case, compare returned IDs with the selected record. A mismatch or failed lookup needs recovery before proceeding. Show a missing link explicitly. Recheck identity when changing the agenda case or returning from another task.
3. Differentiate a personal vote from the board outcome. Deferral leaves the decision open. Approval and rejection require a separate review of the case and recommendation. A locally detected change invalidates that review. The server remains responsible for concurrent updates and finality.
4. Distinguish failed requests from empty queues, an unloaded history from zero events, an unclassified variant from a call, and a missing similarity dimension from a score of zero. Show queue limits and loading or retry controls near the affected content.
5. Preserve the synthetic-data banner, research-use notice, example-scan warning and disconnected states. Keep the update indicator independent of the displayed clock. The clock gives the user's local time and does not establish the age of a record.
6. Keep the patient and study alongside measurement actions. Repeat the patient beside assessment and import actions. Expose identifying text in the accessible description of the action. Use the shared [patient labels](../../frontend/src/lib/patientLabel.ts) for names and MRNs. When an MRN is absent, label the fallback Aurora ID explicitly. Resolve recent shortcuts against the current roster.

These choices follow the identification emphasis in the [SAFER Patient Identification guide, practice 1.3](https://www.healthit.gov/wp-content/uploads/2025/06/Safer-Guide-6.-Patient-Identification-Final.pdf#page=12). The [NIST EHR usability evaluation guidance](https://www.nist.gov/publications/nistir-7804-1technical-evaluation-testing-and-validation-usability-electronic-health) informs the interruption, error and recovery tasks in the [review protocol](beta.md). Software checks have a different scope from observed testing with representative clinicians.

### Accessible density

Keep reading text at a contrast ratio of at least 4.5 to 1, with 3 to 1 for large text and meaningful non-text boundaries where required. Use a clearly visible focus outline. Aim for at least 24 × 24 CSS pixels for individual pointer targets, allowing the exceptions defined by [WCAG 2.2](https://www.w3.org/TR/WCAG22/). The default button is at least 36 px high. Keep values, units and column headings legible when space narrows.

Dense timeline marks keep their actual horizontal date. Additional vertical levels separate colliding targets. The period inspector supports arrow keys, Home, End and Escape. Use a table for precise counts. Provide a keyboard-accessible local scroll area for genuinely two-dimensional data. Keep the active tab visible. [Accessibility overrides](../../frontend/src/styles/accessibility.css) handle forced colors, reduced motion and print.

## Rollout and maintenance

| Pass | Included surfaces | Gate |
|---|---|---|
| 1. Baseline and foundations | Both applications, typography, tokens, shell, login and first-use access | Compare the two themes. Verify stored preference, keyboard entry and local font loading. |
| 2. Daily work | Today, search, patient list, identity strip, longitudinal record, cases, sessions, decisions, calendar | Follow a question to the correct record. Check interrupted selection, observers, cancellation and dense chart access. |
| 3. Evidence | Genomics, variant analysis, molecular board, reanalysis, imaging, diagnostic odyssey, matching, similar patients | Check eligibility, missing evidence, source labels, comparison and viewer boundaries with synthetic studies. |
| 4. Supporting work | Commons, notifications, Abby, Copilot, handbook, capabilities, preferences and administration | Check docked widths, nested dialogs, disabled integrations, role-aware discovery and long tables. |
| 5. Integration | Production bundle, test fixtures, accessibility and image-viewer lab | Run the [verification matrix](../testing/desktop-interface.md). Recheck the affected screens after each fix. |

For future changes, start from an existing primitive, add any feature-specific rules to the narrowest stylesheet and include that stylesheet in [the import order](../../frontend/src/styles/app.css). Test the smallest supported work area, both palettes and a keyboard-only path. When adding a destination, update the navigation model, route matrix, handbook and access tests together. Keep hosted rollout and any change of clinical data source separate from local UI verification.
