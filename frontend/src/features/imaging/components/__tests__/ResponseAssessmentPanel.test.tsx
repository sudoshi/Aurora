import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import ResponseAssessmentPanel from "../ResponseAssessmentPanel";

afterEach(() => {
  resetStores();
  server.resetHandlers();
});

describe("ResponseAssessmentPanel RECIST-only compute, server rationale, and confirmation labels", () => {
  it("offers only Auto and RECIST in computed form, surfaces server rationale, keeps manual rows intact, and distinguishes clinician-confirmed, unconfirmed manual, and computed rows", async () => {
    const user = userEvent.setup();

    server.use(
      http.get("/api/imaging/patients/10/response-assessments", () =>
        HttpResponse.json({
          data: [
            {
              id: 1,
              person_id: 10,
              criteria_type: "recist",
              assessment_date: "2026-12-20T00:00:00Z",
              body_site: "LUNG",
              baseline_study_id: 1,
              current_study_id: 2,
              baseline_value: null,
              nadir_value: null,
              current_value: null,
              percent_change_from_baseline: null,
              percent_change_from_nadir: null,
              response_category: "NE",
              rationale: "Not evaluable: the two studies do not list the same target lesions.",
              source_type: "computed",
              assessed_by: null,
              is_confirmed: true,
              created_at: "2026-12-20T00:00:00Z",
            },
            {
              id: 2,
              person_id: 10,
              criteria_type: "recist",
              assessment_date: "2026-12-25T00:00:00Z",
              body_site: "LUNG",
              baseline_study_id: 1,
              current_study_id: 2,
              baseline_value: 40,
              nadir_value: 22,
              current_value: 22,
              percent_change_from_baseline: -45,
              percent_change_from_nadir: 0,
              response_category: "PR",
              rationale: "Reviewed by radiology.",
              source_type: "manual",
              assessed_by: 42,
              is_confirmed: true,
              created_at: "2026-12-25T00:00:00Z",
            },
            {
              id: 3,
              person_id: 10,
              criteria_type: "deauville",
              assessment_date: "2026-12-26T00:00:00Z",
              body_site: "CHEST",
              baseline_study_id: 1,
              current_study_id: 2,
              baseline_value: null,
              nadir_value: null,
              current_value: null,
              percent_change_from_baseline: null,
              percent_change_from_nadir: null,
              response_category: "SD",
              rationale: "Manual Deauville draft pending sign-off.",
              source_type: "manual",
              assessed_by: 42,
              is_confirmed: false,
              created_at: "2026-12-26T00:00:00Z",
            },
          ],
        }),
      ),
    );

    renderWithProviders(
      <ResponseAssessmentPanel personId={10} studies={[]} />,
    );

    // Compute criteria select offers Auto and RECIST only
    const criteriaSelect = screen.getByLabelText("Criteria");
    const optionValues = Array.from(criteriaSelect.querySelectorAll("option")).map(
      (opt) => (opt as HTMLOptionElement).value,
    );
    expect(optionValues).toEqual(["auto", "recist"]);

    // Limited research-only baseline target comparison description
    expect(
      screen.getByText(/limited research-only baseline target lesion comparison/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/nadir, non-target lesions, and new lesions are not evaluated/i),
    ).toBeInTheDocument();

    // Server rationale shown directly for NE and manual rows
    expect(
      await screen.findByText(/not evaluable: the two studies do not list the same target lesions/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Manual Deauville draft pending sign-off.")).toBeInTheDocument();

    // Status labels: computed unconfirmed, clinician confirmed, unconfirmed manual
    expect(screen.getByText(/computed · unconfirmed/i)).toBeInTheDocument();
    expect(screen.getByText("Clinician confirmed")).toBeInTheDocument();
    expect(screen.getByText("Unconfirmed manual")).toBeInTheDocument();
    // Manual Deauville criteria label preserved intact in history
    expect(screen.getByText("Deauville/Lugano")).toBeInTheDocument();

    // Expanding NE row shows missing metrics explanation and never renders 0.0
    await user.click(screen.getByRole("button", { name: /not evaluable/i }));
    expect(
      screen.getByText(/quantitative measurement values not available/i),
    ).toBeInTheDocument();
    expect(screen.queryByText("0.0")).not.toBeInTheDocument();
  });
});
