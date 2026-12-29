# Standalone research tool. No Aurora app code or database in this image.
FROM python:3.12-slim AS unpack
ADD --checksum=sha256:b8b1be28479f89d81f58c22a5e3584ec7a605bc23d91a62d5147688dbcb5acd1 https://codeload.github.com/WGLab/Phen2Gene/tar.gz/47ab30af0751ff4d2060e9bf241c0a758cd0d7a3 /tmp/src.tar.gz
RUN mkdir -p /phen2gene/lib && cd /phen2gene \
    && tar xzf /tmp/src.tar.gz --strip-components=1 --wildcards '*/phen2gene.py' '*/lib/*.py' '*/LICENSE' \
    && printf '/data\n' > lib/h2gpath.config

FROM python:3.12-slim
LABEL org.opencontainers.image.source="https://github.com/WGLab/Phen2Gene" \
    org.aurora.phen2gene.revision="47ab30af0751ff4d2060e9bf241c0a758cd0d7a3"
ENV OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
RUN python -m pip install --no-cache-dir --only-binary=:all: --disable-pip-version-check numpy==2.2.0
COPY --from=unpack /phen2gene /phen2gene
COPY --chmod=0555 worker.py contract.py /adapter/
USER 65534:65534
WORKDIR /tmp
ENTRYPOINT ["python3", "-B", "/adapter/worker.py"]
