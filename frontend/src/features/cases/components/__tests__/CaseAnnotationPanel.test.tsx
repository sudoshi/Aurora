import { afterEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, localIso, ok, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { CaseAnnotationPanel } from "../CaseAnnotationPanel";

const note = (id: number, domain: string, content: string, extra: object = {}) => ({ id, case_id: 20, user_id: 2, domain, content, record_ref: null, anchored_to: null, created_at: localIso(2026, 3, 2, 9, 5), user: { id: 2, name: "Ilse Marrow" }, ...extra });
const list = () => screen.getAllByRole("listitem").map((li) => li.querySelector(".case-message-body")?.textContent);

afterEach(() => resetStores());

describe("CaseAnnotationPanel", () => {
  it("filters by the parts of the record that are annotated", async () => {
    route("get", "/api/cases/20/annotations", () => ok([note(1, "imaging", "New lesion", { record_ref: "ACC-12" }), note(2, "genomic", "Recheck VAF", { user: null })]));
    renderWithProviders(<CaseAnnotationPanel caseId={20} />);
    const first = (await screen.findByText("New lesion")).closest("li");
    expect(first).toHaveTextContent("ImagingACC-12New lesionIlse Marrow, Mar 2, 2026, 9:05 AM");
    expect(screen.getByText("Recheck VAF").closest("li")).toHaveTextContent("Former member");
    const filter = within(screen.getByRole("group", { name: "Filter annotations" }));
    await userEvent.click(filter.getByRole("button", { name: "Genomic" }));
    expect(list()).toEqual(["Recheck VAF"]);
    await userEvent.click(filter.getByRole("button", { name: "All" }));
    expect(list()).toHaveLength(2);
  });

  it("adds an annotation, reloads the list, and keeps the text when it fails", async () => {
    const loads = route("get", "/api/cases/20/annotations", () => ok([]));
    const sent = route("post", "/api/cases/20/annotations", (_s, n) => (n === 1 ? fail(422, "Invalid", { record_ref: ["The record reference is not valid."] }) : ok(note(3, "imaging", "x"), 201)));
    renderWithProviders(<CaseAnnotationPanel caseId={20} />);
    expect(await screen.findByText("Nothing is annotated yet.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Filter annotations" })).not.toBeInTheDocument();
    const add = screen.getByRole("button", { name: "Add annotation" });
    await userEvent.type(screen.getByLabelText("Annotation"), "   ");
    expect(add).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Annotation"), "Compare with May ");
    await userEvent.type(screen.getByLabelText("Record reference (optional)"), "nowhere");
    await userEvent.selectOptions(screen.getByLabelText("Part of the record"), "imaging");
    await userEvent.click(add);
    expect(await screen.findByRole("alert")).toHaveTextContent("The record reference is not valid.");
    await userEvent.clear(screen.getByLabelText("Record reference (optional)"));
    await userEvent.click(add);
    await waitFor(() => expect(screen.getByLabelText("Annotation")).toHaveValue(""));
    expect(sent.map((s) => s.body)).toEqual([{ domain: "imaging", content: "Compare with May", record_ref: "nowhere" }, { domain: "imaging", content: "Compare with May" }]);
    await waitFor(() => expect(loads).toHaveLength(2));
  });

  it("does not call a failed load an empty list", async () => {
    route("get", "/api/cases/20/annotations", () => fail(500));
    renderWithProviders(<CaseAnnotationPanel caseId={20} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load annotations");
    expect(screen.queryByText("Nothing is annotated yet.")).not.toBeInTheDocument();
  });
});
