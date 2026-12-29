# Phenotype search in the synthetic beta

Aurora uses the Human Phenotype Ontology (release 2026-12-09). Learn more at the [Human Phenotype Ontology project](https://hpo.jax.org/).

The Human Phenotype Ontology Consortium supplies the terms. See [Köhler and colleagues, 2014](https://doi.org/10.1093/nar/gkt1026) and the [HPO license and acknowledgement](https://human-phenotype-ontology.github.io/license.html). The [local search index](../../backend/resources/data/hpo-example-terms.json) includes the release IRI, citation and source. It selects 147 entries with their original identifiers, labels, definitions and exact synonyms. This small demo index does not model ontology relationships or support inference. Propose term corrections upstream.

In an odyssey, type a label, synonym or identifier such as `HP:0001250`, then use the arrow keys and Enter. Confirm the displayed term and mark an explicitly absent feature separately. An empty result in the beta means the example set has no match. It does not describe the complete ontology.

The synthetic server uses its local index even when connected networking is available. Phenopacket export includes the source version. In a separately configured connected deployment, the external lookup may use another version. It caches successful queries and reports upstream failures as unavailable. Review that outbound data flow before enabling it.

When refreshing the examples, retain the original content and source metadata, update the product acknowledgement and export test, then run the HPO unit and feature tests and `e2e/tests/rare-disease.spec.ts`. The [optional prioritization tool](phen2gene.md) uses its own separately reviewed reference.
