import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { fail, ok, rosterPatient, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useProfileStore } from "@/stores/profileStore";
import { PatientsPage } from "../PatientsPage";

const roster = [
  rosterPatient({ id: 1, last_name: "Brill", first_name: "Otto", sex: "M", date_of_birth: "1950-06-01", deceased_at: "2020-05-31", category: "surgical", primary_condition: "Aortic stenosis",
    counts: { condition: 3, visit: 10 }, activity: { visit: { "2020-05": 10 } }, open_flags: 1 }),
  rosterPatient({ id: 2, last_name: "Ashdown", first_name: "Wren", date_of_birth: null, primary_condition: "Glioma", counts: { genomic: 40 }, activity: { imaging: { "2026-02": 1 } },
    case: { id: 20, title: "Board review", status: "in_review", urgency: "routine", clinical_question: null } }),
  rosterPatient({ id: 3, last_name: "Ashdown", first_name: "Alma", date_of_birth: "1980-01-01", category: "rare_disease", counts: { condition: 1 }, activity: { visit: { "2024-01": 1 } }, open_flags: 2,
    case: { id: 21, title: "Odyssey", status: "active", urgency: "emergent", clinical_question: null } }),
];

function Where() { const { pathname, search } = useLocation(); return <output data-testid="where">{pathname + search}</output>; }
const open = (at = "/profiles") => renderWithProviders(<><Routes><Route path="/profiles" element={<PatientsPage />} /><Route path="/profiles/:id" element={<h1>Record</h1>} /></Routes><Where /></>, { initialRoute: at });
const where = () => screen.getByTestId("where").textContent;
const rows = () => within(screen.getByRole("region", { name: "Patients" })).getAllByRole("row").slice(1);
const names = () => rows().map((r) => r.querySelector(".roster-name")?.textContent);

beforeEach(() => { route("get", "/api/workspace/patients", () => ok(roster)); });
afterEach(() => resetStores());

describe("PatientsPage", () => {
  it("shows each patient's age at death or now, entries, flags and the state of the case", async () => {
    open();
    await screen.findByRole("region", { name: "Patients" });
    expect(names()).toEqual(["Ashdown, Alma", "Ashdown, Wren", "Brill, Otto"]);
    const [alma, wren, otto] = rows();
    expect(otto.children[1]).toHaveTextContent("69 MaleDeceased");
    expect(otto.children[4]).toHaveTextContent("131 flag");
    expect(otto.children[5]).toHaveTextContent("None");
    expect(wren.children[1].textContent).toBe("Female");
    expect(within(wren).getByRole("link", { name: /^In review ?case: Board review$/ })).toHaveAttribute("href", "/cases/20");
    expect(alma.children[4]).toHaveTextContent("12 flags");
    expect(alma.children[2]).toHaveTextContent("None recordedRare disease");
    expect(within(alma).getByRole("link", { name: /^Emergent ?case: Odyssey$/ })).toBeInTheDocument();
  });

  it("sorts by activity, entries and age, with unknown ages last", async () => {
    open();
    await screen.findByRole("region", { name: "Patients" });
    const sort = screen.getByLabelText("Sort by");
    await userEvent.selectOptions(sort, "recent");
    expect(names()).toEqual(["Ashdown, Wren", "Ashdown, Alma", "Brill, Otto"]);
    await userEvent.selectOptions(sort, "records");
    expect(names()).toEqual(["Ashdown, Wren", "Brill, Otto", "Ashdown, Alma"]);
    await userEvent.selectOptions(sort, "age");
    expect(names()).toEqual(["Brill, Otto", "Ashdown, Alma", "Ashdown, Wren"]);
  });

  it("matches every word against name, number, problem and case", async () => {
    open("/profiles?q=ash");
    await screen.findByRole("region", { name: "Patients" });
    expect(names()).toEqual(["Ashdown, Alma", "Ashdown, Wren"]);
    await userEvent.type(screen.getByLabelText("Search patients"), " GLIO");
    expect(names()).toEqual(["Ashdown, Wren"]);
    expect(screen.getByText("1 of 3")).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Search patients"));
    await userEvent.type(screen.getByLabelText("Search patients"), "syn-1");
    expect(names()).toEqual(["Brill, Otto"]);
  });

  it("keeps the filters in the address and clears them together", async () => {
    open("/profiles?has=condition");
    await screen.findByRole("region", { name: "Patients" });
    expect(names()).toEqual(["Ashdown, Alma", "Brill, Otto"]);
    await userEvent.click(screen.getByRole("button", { name: "Flagged" }));
    await userEvent.selectOptions(screen.getByLabelText("Category"), "surgical");
    expect(names()).toEqual(["Brill, Otto"]);
    expect(where()).toBe("/profiles?has=condition&show=flagged&category=surgical");
    await userEvent.click(screen.getByRole("button", { name: "With a case" }));
    expect(screen.getByRole("heading", { name: "No patient matches" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(names()).toHaveLength(3);
    expect(where()).toBe("/profiles");
  });

  it("opens a record from anywhere in the row", async () => {
    open();
    await userEvent.click((await screen.findByText("Aortic stenosis")));
    expect(where()).toBe("/profiles/1");
  });

  it("lists recent patients until a filter is set, and forgets them on request", async () => {
    useProfileStore.setState({ recentProfiles: [
      { patientId: 9, name: "Quill, Ines", mrn: "OLD-9", viewedAt: 2 },
      { patientId: 2, name: "Outdated name", mrn: "OLD-2", viewedAt: 1 },
    ] });
    open();
    expect(await screen.findByRole("link", { name: "Wren Ashdown · MRN SYN-2" })).toHaveAttribute("href", "/profiles/2");
    expect(screen.getByRole("link", { name: "Aurora ID 9" })).toHaveAttribute("href", "/profiles/9");
    expect(screen.queryByText(/Quill, Ines|Outdated name|OLD-/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ashdown, Wren" })).toHaveAccessibleDescription("MRN SYN-2");
    await userEvent.type(screen.getByLabelText("Search patients"), "a");
    expect(screen.queryByRole("navigation", { name: "Recently viewed" })).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Search patients"));
    await userEvent.click(screen.getByRole("button", { name: "Clear recent" }));
    expect(screen.queryByRole("navigation", { name: "Recently viewed" })).not.toBeInTheDocument();
    expect(useProfileStore.getState().recentProfiles).toEqual([]);
  });

  it("adds a patient, sends only what was filled in, and opens the new record", async () => {
    const sent = route("post", "/api/patients", (_s, n) => (n === 1 ? fail(422, "The given data was invalid.", { mrn: ["The mrn has already been taken."] }) : ok({ id: 44 }, 201)));
    open();
    await userEvent.click(screen.getByRole("button", { name: "Add patient" }));
    const dialog = within(screen.getByRole("dialog", { name: "Add patient" }));
    await userEvent.type(dialog.getByLabelText("First name"), "Ines");
    await userEvent.type(dialog.getByLabelText("Last name"), "Quill");
    await userEvent.type(dialog.getByLabelText("Medical record number"), "SYN-9");
    fireEvent.change(dialog.getByLabelText("Date of birth"), { target: { value: "1990-02-03" } });
    await userEvent.selectOptions(dialog.getByLabelText("Sex"), "F");
    await userEvent.click(dialog.getByRole("button", { name: "Add patient" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("The mrn has already been taken.");
    expect(dialog.getByLabelText("First name")).toHaveValue("Ines");
    await userEvent.click(dialog.getByRole("button", { name: "Add patient" }));
    await waitFor(() => expect(where()).toBe("/profiles/44"));
    expect(sent[1].body).toEqual({ first_name: "Ines", last_name: "Quill", mrn: "SYN-9", date_of_birth: "1990-02-03", sex: "F" });
  });
});

describe("PatientsPage without patients", () => {
  it("invites the first patient, and reports a failed load as a failure", async () => {
    let down = true;
    route("get", "/api/workspace/patients", () => (down ? fail(500) : ok([])));
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load patients");
    expect(screen.queryByText("No patients yet")).not.toBeInTheDocument();
    down = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("heading", { name: "No patients yet" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  });
});
