import { afterEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { fail, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { DrugInteractionPanel } from "../components/DrugInteractionPanel";
import { GuidelineConcordance } from "../components/GuidelineConcordance";
import { VariantPanel } from "../components/VariantPanel";

/** The AI service answers without the Laravel envelope; the proxy passes it through. */
const answer = (body: object) => HttpResponse.json({ error: null, evidence_grade: "expert_opinion", disclaimer: "Not a diagnosis.", ai_status: "ok", ...body });
const context = { patient_id: 7, conditions: ["Sarcoma"], medications: ["Imatinib"], age: 61, sex: "F" };

afterEach(() => resetStores());

describe("Drug interactions", () => {
  it("needs two medicines, counting the one being considered", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/ai/decision-support/drug-interactions", () => answer({ interactions: [{ drug_a: "Imatinib", drug_b: "Warfarin", severity: "major", mechanism: "CYP2C9", clinical_significance: "Bleeding", recommendation: "Use heparin" }] }));
    renderWithProviders(<DrugInteractionPanel currentMedications={["Imatinib"]} />);
    const check = screen.getByRole("button", { name: "Check interactions" });
    expect(check).toBeDisabled();
    await user.type(screen.getByLabelText("Medication to add (optional)"), "  ");
    expect(check).toBeDisabled();
    await user.type(screen.getByLabelText("Medication to add (optional)"), "Warfarin ");
    await user.click(check);
    const result = within((await screen.findByRole("heading", { name: "Imatinib and Warfarin" })).closest("article") as HTMLElement);
    expect(result.getByText("Major")).toBeInTheDocument();
    expect(result.getByText("Use heparin")).toBeInTheDocument();
    expect(screen.getByText("Evidence grade: Expert opinion. Not a diagnosis.")).toBeInTheDocument();
    expect(posts[0].body).toEqual({ medications: ["Imatinib"], proposed_medication: "Warfarin" });
  });

  it("never presents an outage as the absence of interactions", async () => {
    const user = userEvent.setup();
    route("post", "/api/ai/decision-support/drug-interactions", (_, count) => {
      if (count === 1) return answer({ interactions: [], ai_status: "degraded" });
      return count === 2 ? fail(503) : answer({ interactions: [] });
    });
    renderWithProviders(<DrugInteractionPanel currentMedications={["Imatinib", "Ondansetron"]} />);
    const check = screen.getByRole("button", { name: "Check interactions" });
    await user.click(check);
    expect(await screen.findByText(/Do not treat an empty result as absence of drug interactions/)).toBeInTheDocument();
    expect(screen.queryByText(/named no interaction/)).not.toBeInTheDocument();
    await user.click(check);
    expect(await screen.findByRole("alert")).toHaveTextContent("The interactions could not be checked. Try again.");
    await user.click(check);
    expect(await screen.findByText(/The model named no interaction\. Confirm with a pharmacist/)).toBeInTheDocument();
  });
});

describe("Guideline check", () => {
  it("states disagreement and lets the reader check an alternative", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/ai/decision-support/guidelines", () => answer({ result: { concordant: false, guideline_referenced: "Synthetic guideline 4", supporting_evidence: [], concerns: ["Cardiac history"], alternative_recommendations: ["Pazopanib"], confidence: "low" } }));
    renderWithProviders(<GuidelineConcordance patientContext={context} />);
    await user.type(screen.getByLabelText("Recommendation to check"), "Doxorubicin");
    await user.click(screen.getByRole("button", { name: "Check guidelines" }));
    expect(await screen.findByText("Differs from the guideline")).toBeInTheDocument();
    expect(screen.getByText("Cardiac history")).toBeInTheDocument();
    expect(screen.queryByText("Supporting evidence")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Check this one" }));
    expect(screen.getByLabelText("Recommendation to check")).toHaveValue("Pazopanib");
    // It fills the field and waits for the reader to run it.
    expect(posts.map(({ body }) => body)).toEqual([{ recommendation: "Doxorubicin", patient_context: context, guideline: null }]);
  });

  it("cannot run before the patient is known", async () => {
    const user = userEvent.setup();
    renderWithProviders(<GuidelineConcordance patientContext={null} />);
    await user.type(screen.getByLabelText("Recommendation to check"), "Doxorubicin");
    expect(screen.getByRole("button", { name: "Check guidelines" })).toBeDisabled();
  });
});

describe("Variant interpretation", () => {
  it("needs a gene and a variant, and shows only the lists that hold something", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/ai/decision-support/variant-interpret", () => answer({ interpretation: { gene: "KIT", variant: "p.V559D", classification: "Pathogenic", clinical_significance: "Activating", actionable: true, targeted_therapies: ["Imatinib"], clinical_trials: [] } }));
    renderWithProviders(<VariantPanel />);
    await user.type(screen.getByLabelText("Gene"), " KIT ");
    expect(screen.getByRole("button", { name: "Interpret variant" })).toBeDisabled();
    await user.type(screen.getByLabelText("Variant"), "p.V559D{Enter}");
    expect(await screen.findByText("Actionable")).toBeInTheDocument();
    expect(screen.getByText("Targeted treatments")).toBeInTheDocument();
    expect(screen.queryByText("Related trials")).not.toBeInTheDocument();
    expect(posts[0].body).toMatchObject({ gene: "KIT", variant: "p.V559D" });
  });
});
