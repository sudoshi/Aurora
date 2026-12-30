"""Recorded significance labels shared by the genomic services."""

# The labels RecordedSignificance::PATHOGENIC holds: germline terms, then the somatic ones.
DISEASE_CAUSING_LABELS = frozenset(
    {
        "pathogenic",
        "likely_pathogenic",
        "pathogenic/likely_pathogenic",
        "oncogenic",
        "likely_oncogenic",
        "oncogenic/likely_oncogenic",
    }
)
