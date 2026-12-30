# Imaging comparisons and measurement provenance

The beta lets reviewers inspect recorded measurements and exercise a limited target-lesion comparison. It has no connection to a scanner or PACS. The optional viewer drill uses [generated CT images](../testing/ohif-viewer.md).

## What the interface means

- **Clinician** identifies a manually recorded measurement. **Computed** identifies a derived value. An older row without provenance remains unspecified. A saved computed comparison is unconfirmed.
- **NE** means the recorded inputs are insufficient for this calculation. Missing values are shown as unavailable. A missing target measurement cannot establish a zero diameter or disappearance.
- The automated comparison handles only the supported RECIST target-sum arithmetic: response from baseline and progression from the smallest earlier sum. Inputs must represent comparable target sets with non-negative finite values in millimetres. Studies must belong to the same patient, and the follow-up must be later. Duplicate or inconsistent targets, an unsupported method or a nonpositive baseline produce no comparison.
- Numbered targets match by number with checks on location and side. Otherwise the comparison uses recorded type, name, site and side. A lone unlabelled target on each scan can be paired. Verify identity independently. A changed target set is unevaluable.
- This calculation does not implement lymph-node-specific rules, new lesions or non-target disease. It is unsuitable for automated clinical response determination. Other manually entered criteria remain available for historical review.

The service reports a rationale. It performs no language-model interpretation. Saved calculations with a stale version or inconsistent inputs are marked for recalculation. The current version is `paired-targets-nadir-v3`. Recomputing a result does not confirm it, and recomputing an unchanged result keeps an existing confirmation. [Outcome scoring](fingerprints.md) excludes these unconfirmed comparisons.

## Derived volume values

This path normalizes previously recorded measurements. It does not segment an image. A usable volume determines the entity and source day. Without a volume the longest diameter, then the perpendicular diameter, supplies the reference. Mixed entities, conflicting same-day values and ambiguous dates can make a result unavailable. Diameters from a different date or lesion are omitted. Invalid values and units are ignored, so a result may reflect an earlier usable input.

`measurement_count` counts the returned fields. Laravel verifies provenance and preserves the source day when supplied. A computed copy cannot become a new target measurement. A refusal does not delete earlier measurements. Check the displayed source before use.

## Fixture checks

The golden cohort stores 132 distinct imaging measurements. Two ambiguous targets intentionally have no assigned number. The import keeps each source observation instead of using date and type as a unique key. No missing values were invented to force a response. Test the PHP comparison, the Python response rules and volume selection, the golden seeder and the imaging and outcome API tests together after changing these rules.
