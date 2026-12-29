-- Called only by the loopback Playwright rehearsal. No changes to existing histories.
BEGIN;
DO $$
BEGIN
    IF current_database() <> 'aurora_beta' OR NOT EXISTS (
        SELECT FROM app.users WHERE email = 'reviewer@aurora.example'
    ) THEN
        RAISE EXCEPTION 'The isolated fixture site is required';
    END IF;
END
$$;

WITH patient AS (
    INSERT INTO clinical.patients (mrn, first_name, last_name, date_of_birth, sex, source_type)
    VALUES ('SYN-PAGE-001', 'Synthetic', 'Pagination', '1970-01-01', 'Female', 'browser-fixture')
    ON CONFLICT (mrn) DO NOTHING
    RETURNING id
)
INSERT INTO clinical.measurements
    (patient_id, measurement_name, concept_code, value_numeric, unit, measured_at)
SELECT patient.id, 'Synthetic reading', 'DEMO_1', n, 'demo', DATE '2020-01-01' + n
FROM patient CROSS JOIN generate_series(1, 327) AS n;

SELECT p.id FROM clinical.patients p JOIN clinical.measurements m ON m.patient_id = p.id
WHERE p.mrn = 'SYN-PAGE-001' AND p.source_type = 'browser-fixture'
GROUP BY p.id HAVING count(*) = 327;
COMMIT;
