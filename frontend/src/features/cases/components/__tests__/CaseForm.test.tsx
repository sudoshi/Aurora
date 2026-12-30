import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { axe } from "vitest-axe";
import { server } from "@/test/mocks/server";
import { CaseForm } from "../CaseForm";
import type { ClinicalCase } from "../../types/case";

afterEach(() => {
  server.resetHandlers();
});

function renderForm(clinicalCase?: ClinicalCase | null, presetPatient?: { id: number; first_name: string; last_name: string; mrn: string }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onSubmit = vi.fn();
  const rendered = render(
    <QueryClientProvider client={qc}>
      <CaseForm clinicalCase={clinicalCase} presetPatient={presetPatient} onSubmit={onSubmit} onClose={() => {}} />
    </QueryClientProvider>,
  );
  return { onSubmit, ...rendered };
}

describe("CaseForm template-driven fields", () => {
  it("renders the selected template's structured-data fields", async () => {
    renderForm();
    const tplSelect = await screen.findByLabelText(/board template/i);
    fireEvent.change(tplSelect, { target: { value: "oncology-tumor-board" } });
    expect(await screen.findByLabelText(/primary site/i)).toBeInTheDocument();
  });

  it("submits structured_data and template_id", async () => {
    const { onSubmit } = renderForm();
    fireEvent.change(await screen.findByLabelText(/title/i), { target: { value: "Case A" } });
    fireEvent.change(await screen.findByLabelText(/board template/i), { target: { value: "oncology-tumor-board" } });
    fireEvent.change(await screen.findByLabelText(/primary site/i), { target: { value: "lung" } });
    fireEvent.click(screen.getByRole("button", { name: /create|save/i }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          template_id: 1,
          structured_data: expect.objectContaining({ primary_site: "lung" }),
        }),
      ),
    );
  });

  it("links the preset patient, and leaves it out once cleared", async () => {
    const { onSubmit } = renderForm(null, { id: 43, first_name: "Orla", last_name: "Tevrin", mrn: "CX-RD-003" });
    expect(screen.getByRole("status")).toHaveTextContent("Orla Tevrin · MRN CX-RD-003");
    fireEvent.change(screen.getByLabelText(/title/i), { target: { value: "Ataxia" } });
    fireEvent.click(screen.getByRole("button", { name: /create case/i }));
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ patient_id: 43 }));
    fireEvent.click(screen.getByRole("button", { name: /clear patient/i }));
    fireEvent.click(screen.getByRole("button", { name: /create case/i }));
    expect(onSubmit.mock.lastCall?.[0]).not.toHaveProperty("patient_id");
  });

  it("renders number/select fields sending strings for Cardiac Heart Team template", async () => {
    server.use(
      http.get("/api/case-templates", () =>
        HttpResponse.json({
          success: true,
          data: [
            {
              id: 10,
              slug: "cardiac-heart-team-tavr",
              name: "Cardiac Heart Team / TAVR (research demo)",
              specialty: "surgical",
              case_type: "surgical_review",
              description: "Synthetic research demo",
              time_model: "episode_of_care",
              data_schema: [
                { key: "referral_question", label: "Referral question", type: "string", required: true },
                { key: "nyha_class", label: "NYHA class (I / II / III / IV)", type: "string", required: false, options: ["I", "II", "III", "IV"] },
                { key: "aortic_valve_area_cm2", label: "Aortic valve area (cm²)", type: "number", required: false },
              ],
              candidacy_rubric: null,
              decision_types: ["treatment_recommendation"],
              agenda: [],
              state_machine: null,
              is_active: true,
            },
          ],
        }),
      ),
    );

    const { onSubmit } = renderForm();
    expect(screen.getByRole("dialog", { name: /new case/i })).toBeInTheDocument();

    fireEvent.change(await screen.findByLabelText(/title/i), {
      target: { value: "Synthetic TAVR Review" },
    });
    fireEvent.change(await screen.findByLabelText(/board template/i), {
      target: { value: "cardiac-heart-team-tavr" },
    });

    const referralInput = await screen.findByLabelText(/referral question/i);
    expect(referralInput).toBeRequired();

    const nyhaSelect = screen.getByLabelText(/nyha class/i);
    expect(nyhaSelect.tagName).toBe("SELECT");

    const avaInput = screen.getByLabelText(/aortic valve area/i);
    expect(avaInput).toHaveAttribute("type", "number");

    fireEvent.change(referralInput, { target: { value: "Evaluate TAVR vs SAVR" } });
    fireEvent.change(nyhaSelect, { target: { value: "III" } });
    fireEvent.change(avaInput, { target: { value: "0.7" } });

    fireEvent.click(screen.getByRole("button", { name: /create case/i }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          template_id: 10,
          specialty: "surgical",
          case_type: "surgical_review",
          structured_data: {
            referral_question: "Evaluate TAVR vs SAVR",
            nyha_class: "III",
            aortic_valve_area_cm2: "0.7",
          },
        }),
      ),
    );
  });

  it("supports searchable PatientAutocomplete selection by keyboard, error/empty states, creating without patient, preserving patient on edit, and explicit null clear on edit", async () => {
    let searchCalls = 0;
    server.use(
      http.get("/api/patients/search", ({ request }) => {
        const q = new URL(request.url).searchParams.get("q") ?? "";
        searchCalls += 1;
        if (q === "err") {
          return HttpResponse.json({ message: "Search failed" }, { status: 500 });
        }
        if (q === "none") {
          return HttpResponse.json({ success: true, data: [] });
        }
        return HttpResponse.json({
          success: true,
          data: [
            { id: 154, mrn: "SYN-0154", first_name: "Ada", last_name: "Lovelace", date_of_birth: null, sex: "F", race: null, ethnicity: null, deceased_at: null },
            { id: 155, mrn: "SYN-0155", first_name: "Alan", last_name: "Turing", date_of_birth: null, sex: "M", race: null, ethnicity: null, deceased_at: null },
          ],
        });
      }),
    );

    // 1. Create without patient omits patient_id
    const first = renderForm();
    fireEvent.change(await screen.findByLabelText(/title/i), { target: { value: "No Patient Case" } });
    expect((await axe(first.container)).violations).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /create case/i }));
    await waitFor(() => expect(first.onSubmit).toHaveBeenCalledTimes(1));
    expect(first.onSubmit.mock.calls[0][0]).not.toHaveProperty("patient_id");
    first.unmount();

    // 2. Search error vs empty vs keyboard ArrowDown + Enter selection
    const second = renderForm();
    fireEvent.change(await screen.findByLabelText(/title/i), { target: { value: "Linked Patient Case" } });
    const patientInput = screen.getByRole("combobox", { name: /patient \(optional\)/i });

    fireEvent.change(patientInput, { target: { value: "err" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/unable to search patients/i);

    fireEvent.change(patientInput, { target: { value: "none" } });
    expect(await screen.findByText(/no matching patients found/i)).toBeInTheDocument();

    fireEvent.change(patientInput, { target: { value: "ad" } });
    await screen.findByRole("option", { name: /Lovelace, Ada/i });
    fireEvent.keyDown(patientInput, { key: "ArrowDown" });
    fireEvent.keyDown(patientInput, { key: "Enter" });

    expect(screen.getByRole("status")).toHaveTextContent(/Alan Turing · MRN SYN-0155/i);
    fireEvent.click(screen.getByRole("button", { name: /create case/i }));
    await waitFor(() =>
      expect(second.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Linked Patient Case", patient_id: 155 }),
      ),
    );
    expect(searchCalls).toBeGreaterThanOrEqual(3);
    second.unmount();

    // 3. Edit preserves existing patient_id when untouched
    const existingCase = {
      id: 9,
      title: "Existing Case",
      specialty: "oncology",
      case_type: "tumor_board",
      urgency: "routine",
      status: "active",
      patient_id: 42,
      clinical_question: null,
      summary: null,
      created_by: 1,
      scheduled_at: null,
      closed_at: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    } as ClinicalCase;

    const third = renderForm(existingCase);
    expect(screen.getByRole("status")).toHaveTextContent(/linked patient #42/i);
    fireEvent.click(screen.getByRole("button", { name: /update case/i }));
    await waitFor(() =>
      expect(third.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ patient_id: 42 }),
      ),
    );
    third.unmount();

    // 4. Edit sends patient_id: null on explicit clear
    const fourth = renderForm(existingCase);
    fireEvent.click(screen.getByRole("button", { name: /clear patient/i }));
    fireEvent.click(screen.getByRole("button", { name: /update case/i }));
    await waitFor(() =>
      expect(fourth.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ patient_id: null }),
      ),
    );
  });
});
