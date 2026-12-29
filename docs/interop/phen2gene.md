# Isolated Phen2Gene experiment

W9-T04 provides a one-shot research tool for a generated Phenopacket from Aurora. It is separate from the website. No ranking appears in case review and no user action sends a profile to a provider.

## Rehearse with fictional data

The image builds the [upstream CLI](https://github.com/WGLab/Phen2Gene/tree/47ab30af0751ff4d2060e9bf241c0a758cd0d7a3) from a pinned, checksum-verified archive. The repository includes its license in the image. The [upstream output writer](https://github.com/WGLab/Phen2Gene/blob/47ab30af0751ff4d2060e9bf241c0a758cd0d7a3/lib/output.py) defines the tabular format. Build time requires access to the source and Python package registries. Test time requires only the local image.

```bash
docker build -t aurora-phen2gene:47ab30af0751 docker/phen2gene
python3 -B -m unittest discover -v docker/phen2gene
```

The tests use fabricated reference entries with the real command-line program. They check exclusion, conflicting inputs, the container boundary and output validation. A successful test establishes software interoperability. It says nothing about scientific performance.

## Operator use

Use only a dedicated reference directory reviewed for the study. It must be readable by the container user, with `skewness` and `Knowledgebase` underneath. Do not use the host root, a home directory, shared patient storage or a directory containing credentials. Aurora supplies no H2GKB data. Record its origin, permissions, checksum and release separately. The `--release` argument is the operator's label.

Export a synthetic record from the rare-disease workspace. Run the following from the repository root after substituting the actual reviewed directory and release.

```bash
python3 -B docker/phen2gene/run.py \
  --reference /absolute/path/to/H2GKB --release approved-release \
  < synthetic.phenopacket.json
```

- The host accepts up to 1 MiB and 256 features. It extracts distinct, observed HPO identifiers and discards excluded terms, subject details, narrative and labels. Conflicting observations and an empty observed set stop the run.
- The child gets those identifiers on standard input, a read-only reference mount and temporary scratch space. It has no network, added capabilities, application environment or database. The wrapper limits memory, CPU, processes, scratch space and runtime. A failed child produces an error without repeating input or diagnostic content.
- The worker checks support for every observed term, runs the skewness-weighted CLI and validates the entire output table. The JSON identifies the revision, reference release, number of observed terms, total candidate count and truncation. At most 50 candidates are returned.
- Scores are relative within this run. Use them only to exercise the workflow. No clinical accuracy, calibration or real reference coverage has been evaluated.

Changes to the upstream revision require a new source checksum, tag, contract revision, output validation and repeat of the rehearsal.
