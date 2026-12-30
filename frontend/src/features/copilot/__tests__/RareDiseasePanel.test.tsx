import { afterEach, describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { RareDiseasePanel } from "../components/RareDiseasePanel";

const context = { patient_id: 7, conditions: ["Myopia"], medications: [], age: 21, sex: "F" };
const match = { disease_name: "Marfan syndrome", omim_id: "OMIM:154700", confidence: "medium", matching_features: ["Ectopia lentis"], distinguishing_features: ["Bifid uvula"], recommended_workup: [], genetic_testing: ["FBN1 sequencing"] };

describe("Rare disease matching", () => {
  afterEach(() => resetStores());

  it("sends each finding once and never reads an outage as a negative result", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/ai/decision-support/rare-disease", (_, count) => HttpResponse.json(count === 1 ? { matches: [match], ai_status: "ok" } : { matches: [], ai_status: count === 2 ? "degraded" : "ok" }));
    renderWithProviders(<RareDiseasePanel patientContext={context} />);
    const run = screen.getByRole("button", { name: "Suggest diagnoses" });
    expect(run).toBeDisabled();
    await user.type(screen.getByLabelText("Findings, one per line"), "Ectopia lentis{Enter} {Enter}Ectopia lentis{Enter}Tall stature");
    await user.click(run);
    expect(await screen.findByRole("heading", { name: "Marfan syndrome" })).toBeInTheDocument();
    expect(screen.getByText("OMIM 154700, check this number")).toBeInTheDocument();
    expect(screen.queryByText("Suggested workup")).not.toBeInTheDocument();
    expect(posts[0].body).toEqual({ symptoms: ["Ectopia lentis", "Tall stature"], patient_context: context });
    await user.click(run);
    expect(await screen.findByText(/An empty result does not rule anything out/)).toBeInTheDocument();
    expect(screen.queryByText(/suggested no diagnosis/)).not.toBeInTheDocument();
    await user.click(run);
    expect(await screen.findByText(/suggested no diagnosis/)).toBeInTheDocument();
  });
});
