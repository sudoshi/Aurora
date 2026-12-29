"""Tests for fingerprint encoders."""

import pytest

from app.services.fingerprint_encoder import (
    _text_features,
    encoder_version,
    _normalize,
    _to_pgvector_string,
    encode_clinical,
    encode_genomic,
    encode_volumetric,
)


def test_normalize_zero_vector():
    import numpy as np

    vec = np.zeros(10)
    result = _normalize(vec)
    assert all(v == 0.0 for v in result)


def test_normalize_unit_vector():
    import numpy as np

    vec = np.array([3.0, 4.0])
    result = _normalize(vec)
    assert abs(np.linalg.norm(result) - 1.0) < 1e-6


@pytest.mark.asyncio
async def test_offline_mode_never_invents_a_text_signal(monkeypatch):
    from app.services import fingerprint_encoder as fp

    monkeypatch.setattr(fp.settings, "fingerprint_encoder", "structured")

    async def no_request(*args, **kwargs):
        pytest.fail("Structured comparisons must stay offline")

    monkeypatch.setattr(fp, "_embedding_with_model", no_request)
    assert encoder_version() == "structured-v2"
    assert not (await _text_features("example")).any()
    assert not (await _text_features("different content")).any()


@pytest.mark.asyncio
async def test_provider_change_requires_a_new_version_and_no_silent_fallback(
    monkeypatch,
):
    from unittest.mock import AsyncMock
    from app.services import fingerprint_encoder as fp

    monkeypatch.setattr(fp.settings, "fingerprint_encoder", "ollama")
    monkeypatch.setattr(fp.settings, "ollama_model", "test:v1")
    one = encoder_version()
    monkeypatch.setattr(fp.settings, "ollama_model", "test:v2")
    assert encoder_version() != one
    assert len(encoder_version()) <= 32
    provider = AsyncMock(return_value=([0.1] * 768, "test:v2"))
    monkeypatch.setattr(fp, "_embedding_with_model", provider)
    assert (await _text_features("fixture")).shape == (192,)
    provider.assert_awaited_once_with("fixture", encoder="ollama")
    provider.side_effect = RuntimeError("unavailable")
    with pytest.raises(RuntimeError, match="unavailable"):
        await _text_features("fixture")


def test_to_pgvector_string():
    import numpy as np

    vec = np.array([0.1, 0.2, 0.3])
    result = _to_pgvector_string(vec)
    assert result.startswith("[")
    assert result.endswith("]")
    assert "0.100000" in result


@pytest.mark.asyncio
async def test_encode_genomic_empty_raises():
    with pytest.raises(ValueError, match="No variants"):
        await encode_genomic(1, [])


@pytest.mark.asyncio
async def test_encode_genomic_produces_vector():
    variants = [
        {
            "gene": "BRAF",
            "variant": "V600E",
            "variant_type": "SNV",
            "allele_frequency": 0.45,
            "clinical_significance": "pathogenic",
        },
        {
            "gene": "TP53",
            "variant": "R175H",
            "variant_type": "SNV",
            "allele_frequency": 0.3,
            "clinical_significance": "pathogenic",
        },
    ]
    vector_str, confidence = await encode_genomic(1, variants)
    assert vector_str.startswith("[")
    assert 0.0 < confidence <= 1.0
    # Verify 256 dimensions
    values = vector_str.strip("[]").split(",")
    assert len(values) == 256


@pytest.mark.asyncio
async def test_encode_volumetric_empty_raises():
    with pytest.raises(ValueError, match="No imaging"):
        await encode_volumetric(1, [])


@pytest.mark.asyncio
async def test_encode_volumetric_produces_vector():
    studies = [
        {
            "modality": "CT",
            "body_part": "chest",
            "study_date": "2026-01-01",
            "measurements": [
                {"measurement_type": "RECIST", "value_numeric": 25.0, "unit": "mm"}
            ],
            "segmentations": [{"volume_mm3": 15000.0, "label": "tumor"}],
        }
    ]
    vector_str, confidence = await encode_volumetric(1, studies)
    assert vector_str.startswith("[")
    assert 0.0 < confidence <= 1.0


@pytest.mark.asyncio
async def test_encode_clinical_empty_raises():
    with pytest.raises(ValueError, match="No clinical"):
        await encode_clinical(1, [], [], [], [], [])


@pytest.mark.asyncio
async def test_encode_clinical_produces_vector():
    vector_str, confidence = await encode_clinical(
        patient_id=1,
        conditions=[
            {"concept_name": "NSCLC", "domain": "oncology", "status": "active"}
        ],
        medications=[{"drug_name": "pembrolizumab", "status": "active"}],
        drug_eras=[],
        measurements=[],
        visits=[{"visit_type": "outpatient"}],
    )
    assert vector_str.startswith("[")
    assert 0.0 < confidence <= 1.0
    values = vector_str.strip("[]").split(",")
    assert len(values) == 256


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("label", "positive", "uncertain"),
    [
        ("Pathogenic", True, False),
        ("  likely  pathogenic ", True, False),
        ("Pathogenic/Likely_pathogenic", True, False),
        ("VUS", False, True),
        ("Uncertain_Significance", False, True),
        ("Conflicting classifications of pathogenicity", False, False),
        ("pathogenic/other", False, False),
        ("likely risk allele", False, False),
        (None, False, False),
    ],
)
async def test_structured_genomics_uses_exact_recorded_groups(
    monkeypatch, label, positive, uncertain
):
    from app.config import settings

    monkeypatch.setattr(settings, "fingerprint_encoder", "structured")
    vector, _ = await encode_genomic(
        1, [{"gene": "TEST", "variant_type": "snv", "clinical_significance": label}]
    )
    fields = list(map(float, vector.strip("[]").split(",")))
    assert bool(fields[1]) is positive
    assert bool(fields[2]) is uncertain
    assert fields[4] > 0
