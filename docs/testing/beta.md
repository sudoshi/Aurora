# Aurora beta walkthrough

**Use only fictional data.** The login page and signed-in workspace should both display **Synthetic beta · No real patient data**. If the marker is missing, stop and confirm the environment with the operator. Do not enter real names, dates, images, reports, contact details or clinical notes.

Open [the internal beta](https://aurora.acumenus.net/login) and sign in with an assigned test account. Complete the required password change if prompted. The operator can supply a second test account for collaborative workflows. Use separate browser profiles. Two tabs in the same profile can share sign-in state.

## Acceptance worksheet

[Download the standalone worksheet](Aurora-Beta.html) and open it in a browser. It includes the fictional upload, a printable checklist and a results download. The worksheet runs locally. Download results before closing or refreshing the tab.

Record the revision, browser, viewport, account role and pass/fail result for each step. Use one distinct fictional label per session, for example `Demo review 07`.

| Check | Action | Expected result |
|---|---|---|
| 1. Access | Open sign-in, visit registration and return. Sign in and use the keyboard to navigate. | Registration explains assigned access. Focus is visible and the dashboard opens after sign-in. |
| 2. Find a patient | Press Ctrl+K or use the header search. Open a generated patient and review the timeline. | Results open the selected record. Returning to the list preserves a usable search. |
| 3. Create a case | In New Case, search by fictional name or MRN, for example `DEMO-ON-001`, and select the intended record. Enter a title, priority and question. Open Team → Add Member, find your teammate by display name and select Reviewer. | The case appears in the matching worklist and authorized teammates can open it. |
| 4. Hold a session | As creator, create a meeting, add the case, set the allotted time and start. End it after the vote. | The agenda is visible to participants. Ending the session locks agenda changes. |
| 5. Record a decision | On the case Decisions tab, propose a fictional action, vote with a second account, add a follow-up and mark it complete. Finalize the proposal. | Votes, status and the follow-up update after saving and persist after reload. |
| 6. Discuss | In Commons open General as both users. Send a message, add a reply, a reaction and a harmless text attachment. | The other user sees the change. The attachment opens while signed in. Reload preserves the thread. |
| 7. Review imaging | Page through the studies, open one study and switch to Measurements and back. | Study details and measurements stay separate. The viewer reports that it is disconnected. No external images load. |
| 8. Review genomics | Try the [provided synthetic file](fixtures/review-example.vcf) using the instructions below. Inspect the result and the skipped row. | Unknown builds remain unknown. Unmatched records require review. Skipped rows remain visible after a successful import. |
| 9. Inspect summaries | Open genomic analysis, change tabs and select a generated patient in Tumor Board. | The page distinguishes a missing record from a recorded variant and explains unavailable estimates. |
| 10. Check offline states | Open the assistant and try an on-demand inquiry. Check remote search and reference sync. Where Gemini is connected, the assistant answers and marks its reply as AI-written. | Unavailable functions explain why. No external messages are sent and manual decisions remain usable. |
| 11. Preferences | Change a display field and a notification preference, save and reload. | Preferences persist. Delivery is disabled for the exercise. |
| 12. End safely | Sign out, use Back, then have the next tester sign in with their own account. | Protected views require sign-in. The previous user's chat and recent profiles are cleared. |

## Two short exercises

**Review an upload.** Save [review-example.vcf](fixtures/review-example.vcf) with its original extension. This invented software fixture contains no person, sample, reference build or clinical interpretation. Select **Genomics → Upload Variants**, use an unmatched fictional sample label such as `TEST-UNMATCHED-07`, leave **Genome Build** at **Unknown** and choose **Upload & Parse**. Expect **Review required** and one skipped row. Reopen the upload and confirm the reason remains visible. End the exercise there. Do not link it to any person or import it into a shared record.

**Capture an example phenotype.** In Rare Disease, create or open a synthetic odyssey. Search for `Seiz` and select `HP:0001250` from the suggestions. Try a second term and mark it absent. Reopen the odyssey and confirm the distinction is preserved in its Phenopacket export. The [local example set](../interop/hpo.md) contains 147 entries. An empty search covers this set only.

## Accessibility pass

Repeat the main flows on a laptop at 1280 × 800 and with the keyboard alone. On a 1920 × 1080 workstation, repeat the record and decision reviews at 200% browser zoom. Follow the [desktop checks](../ux/beta.md). Check that Tab stays in an open dialog, Escape closes a dismissible dialog, and focus returns to the initiating control. An enforced password change cannot be dismissed.

## Reporting a problem

Use the [feedback worksheet](participant-feedback.md). Give the operator a short description, the step number, the synthetic label, the expected and observed result, time with timezone, browser and the displayed request ID if available. Include only a cropped and reviewed screenshot. Exclude passwords, tokens, raw requests, patient identifiers and browser state. For an unexpected real record or an access concern, stop the exercise and follow [private reporting](../../SECURITY.md).
