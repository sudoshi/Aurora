"""Run after Laravel migrates and seeds an isolated Aurora beta database.

The database transaction is always rolled back. The normal unit suite uses
no database. No embedding provider or language model is contacted here.
"""

import os
from contextlib import contextmanager

import pytest
from sqlalchemy import event, text
from sqlalchemy.orm import Session

from app.db import get_engine
from app.routers import copilot, decisions, imaging
from app.services import embedding_service as embedding
from app.services import outcome_computer as outcome
from app.services import similarity_service as similarity


@pytest.fixture()
def db(monkeypatch):
    if os.getenv("AURORA_SYNTHETIC_BETA") != "true":
        pytest.fail("Only run these contracts against the synthetic beta fixture")
    engine = get_engine()
    assert (engine.url.database or "").endswith(("_beta", "_e2e", "_test"))
    with engine.connect() as connection:
        tx = connection.begin()
        try:
            assert connection.scalar(
                text(
                    "SELECT EXISTS (SELECT 1 FROM app.users WHERE email = 'reviewer@aurora.example')"
                )
            )

            @contextmanager
            def scoped_session():
                with Session(bind=connection) as session:
                    yield session
                    session.commit()

            for module in (copilot, decisions, embedding, similarity, outcome):
                monkeypatch.setattr(module, "get_session", scoped_session)
            yield connection
        finally:
            tx.rollback()


def test_summary_notes_and_linked_case_use_the_migrated_columns(db):
    visit_id, patient_id = db.execute(
        text("SELECT id, patient_id FROM clinical.visits ORDER BY id LIMIT 1")
    ).one()
    assert copilot._fetch_session_data(visit_id)["patient_id"] == patient_id
    profile = copilot._fetch_patient_summary_data(patient_id)
    assert profile["patient_id"] == patient_id
    case_id = db.scalar(
        text(
            "SELECT id FROM app.cases WHERE id <> :pid AND deleted_at IS NULL LIMIT 1"
        ),
        {"pid": patient_id},
    )
    db.execute(
        text("UPDATE app.cases SET patient_id=:pid WHERE id=:id"),
        {"id": case_id, "pid": patient_id},
    )
    assert copilot._fetch_case_data(case_id)["patient_id"] == patient_id
    db.execute(
        text("UPDATE app.cases SET patient_id=NULL WHERE id=:id"), {"id": case_id}
    )
    with pytest.raises(ValueError, match="linked patient"):
        copilot._fetch_case_data(case_id)


def test_decision_context_does_not_report_historical_medications_as_current(db):
    patient_id = db.scalar(
        text(
            "SELECT patient_id FROM clinical.medications WHERE status IN ('discontinued','completed') LIMIT 1"
        )
    )
    active = db.execute(
        text(
            "SELECT drug_name FROM clinical.medications WHERE status='active' AND patient_id=:pid"
        ),
        {"pid": patient_id},
    ).scalars()
    context = decisions._fetch_clinical_context(patient_id)
    assert sorted(item["name"] for item in context["medications"]) == sorted(active)
    assert isinstance(decisions._fetch_patient_genes(patient_id), list)


def test_embedding_roundtrip_and_similarity_filters(db):
    vector = [1.0] + [0.0] * 767
    for patient_id in [1, 2]:
        snapshot = embedding._fetch_patient_data(patient_id)
        assert embedding.build_patient_text(snapshot)
        embedding._store_embedding(patient_id, vector, "first")
        embedding._store_embedding(patient_id, vector, "synthetic-test")
    stats = similarity.get_embedding_stats()
    assert stats["models"]["synthetic-test"] == 2
    matches = similarity.search_similar(1, filters={"age_range": [0, 120]})
    assert any(match.patient_id == 2 for match in matches)
    shared = similarity._fetch_patient_clinical_sets(1)
    results = similarity.search_by_embedding(
        vector,
        filters={
            "conditions": list(shared["conditions"]),
            "genomics": list(shared["genomics"]),
        },
    )
    assert any(row["patient_id"] == 1 for row in results)


@pytest.mark.asyncio
async def test_patient_scoped_measurement_lookup_and_trends(db):
    patient_id = db.scalar(
        text("""
        SELECT s.patient_id FROM clinical.imaging_measurements m
        JOIN clinical.imaging_studies s ON s.id=m.imaging_study_id
        WHERE m.value_numeric IS NOT NULL AND s.patient_id IS NOT NULL
        AND m.source_type IS DISTINCT FROM 'ai_extraction' LIMIT 1
    """)
    )
    trends = await imaging._fetch_patient_trends(patient_id)
    assert trends
    kind = trends[0]["measurement_type"]
    assert await imaging._fetch_patient_trends(patient_id, kind)
    study = trends[0]["study_id"]
    records = await imaging._fetch_study_measurements(study, patient_id)
    assert (
        records
        and {
            "study_date",
            "body_site",
            "laterality",
            "measurement_name",
            "target_lesion_number",
        }
        <= records[0].keys()
    )
    assert not await imaging._fetch_study_measurements(study, patient_id + 1)


def test_federation_uses_clinical_fingerprint_and_coded_filters(db, monkeypatch):
    import json
    from app.services import federation_client as federation

    monkeypatch.setattr(federation, "get_session", embedding.get_session)
    vector = [0.5] * 256
    db.execute(
        text("""
        INSERT INTO clinical.patient_fingerprints
            (patient_id, clinical_available, clinical_vector, encoder_version)
        VALUES (1, true, CAST(:v AS vector), 'demo')
        ON CONFLICT (patient_id) DO UPDATE SET clinical_available=true,
            clinical_vector=EXCLUDED.clinical_vector, encoder_version='demo'
    """),
        {"v": json.dumps(vector)},
    )
    source, stored, version = federation._fingerprint(1)
    assert json.loads(stored) == vector
    assert version == "demo"
    assert source == db.scalar(
        text("SELECT source_type FROM clinical.patients WHERE id=1")
    )
    db.execute(
        text(
            "UPDATE clinical.patient_fingerprints SET clinical_available=false WHERE patient_id=1"
        )
    )
    assert federation._fingerprint(1)[1:] == (None, None)

    embedding._store_embedding(1, [1.0] * 768, "synthetic-filter")
    code = db.scalar(
        text("""
        SELECT upper(vocabulary || ':' || concept_code) FROM clinical.conditions
        WHERE patient_id=1 AND concept_code IS NOT NULL AND vocabulary IS NOT NULL LIMIT 1
    """)
    )
    assert code
    matches = similarity.search_by_embedding(
        [1.0] * 768, filters={"condition_codes": [code]}
    )
    assert any(match["patient_id"] == 1 for match in matches)


def test_local_search_rejects_unconfirmed_models_and_batches_the_reranking(db):
    vector = [1.0] + [0.0] * 767
    for pid in range(1, 12):
        embedding._store_embedding(pid, vector, "synthetic-v2")
    embedding._store_embedding(12, vector, "synthetic-v1")
    queries = []

    def count_query(*args):
        queries.append(args[2])

    event.listen(db, "before_cursor_execute", count_query)
    try:
        for count in (1, 10, 20):
            queries.clear()
            result = similarity.search_similar(1, top_k=count)
            assert len(result) == min(count, 10)
            assert {p.patient_id for p in result}.issubset(set(range(2, 12)))
            assert len(queries) == 3
    finally:
        event.remove(db, "before_cursor_execute", count_query)
    db.execute(
        text(
            "UPDATE clinical.patient_embeddings SET model_version=NULL WHERE patient_id=1"
        )
    )
    with pytest.raises(ValueError, match="unconfirmed"):
        similarity.search_similar(1)


def test_outcome_uses_only_confirmed_assessments_on_migrated_postgres(db):
    patient_id, baseline, followup = db.execute(
        text("""
        SELECT patient_id, min(id), max(id) FROM clinical.imaging_studies
        WHERE patient_id IS NOT NULL GROUP BY patient_id HAVING count(*) > 1
        ORDER BY patient_id LIMIT 1
    """)
    ).one()
    params = {"pid": patient_id, "baseline": baseline, "current": followup}
    db.execute(
        text("""
        UPDATE clinical.imaging_response_assessments SET is_confirmed=false
        WHERE patient_id=:pid
    """),
        params,
    )
    db.execute(
        text("""
        INSERT INTO clinical.imaging_response_assessments
        (patient_id, criteria_type, baseline_study_id, current_study_id,
         assessment_date, response_category, is_confirmed)
        VALUES (:pid,'recist',:baseline,:current, CURRENT_DATE,'CR',false)
    """),
        params,
    )
    assert outcome.compute_outcome(patient_id)["tumor_response"] is None
    db.execute(
        text("""
        INSERT INTO clinical.imaging_response_assessments
        (patient_id, criteria_type, baseline_study_id, current_study_id,
         assessment_date, response_category, is_confirmed, source_type, assessed_by)
        VALUES (:pid,'recist',:baseline,:current, CURRENT_DATE,'PD',true, 'manual',
                (SELECT id FROM app.users WHERE email='reviewer@aurora.example'))
    """),
        params,
    )
    result = outcome.compute_outcome(patient_id)
    assert result["tumor_response"] == 0
    assert result["composite"] is not None
