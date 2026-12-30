import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, ok, paged, rosterPatient, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { Where } from "@/test/Where";
import type { ImagingStudy, TimelineStudy } from "../../types";
import { ImagingCourse } from "../ImagingCourse";
import { LinkStudiesDialog } from "../LinkStudiesDialog";
import PatientImagingTimeline from "../PatientImagingTimeline";
import { PatientImagingHistory } from "../PatientImagingHistory";
import { RecordResponseDialog } from "../RecordResponseDialog";
import { StudyBrowser } from "../StudyBrowser";

const timelineStudy = (id: number, date: string | null, overrides: Partial<TimelineStudy> = {}): TimelineStudy => ({
  id, study_instance_uid: `1.${id}`, study_date: date, modality: "CT", body_part: "CHEST", body_part_examined: "CHEST", study_description: `Study ${id}`,
  num_series: 1, num_images: 10, status: "pending", measurement_count: 0, ...overrides,
});
const study = (id: number, date: string | null, overrides: Partial<ImagingStudy> = {}): ImagingStudy => ({
  id, source_id: null, source_type: null, patient_id: 7, person_id: 7, study_uid: `1.${id}`, study_instance_uid: `1.${id}`, accession_number: null, modality: "CT", body_part: "CHEST", body_part_examined: "CHEST",
  study_description: `Study ${id}`, description: null, study_date: date, num_series: 1, num_images: 10, num_instances: 10, dicom_endpoint: null, orthanc_study_id: null, wadors_uri: null, status: "pending", ...overrides,
});
const drug = (name: string, start: string, end: string | null) => ({ drug_concept_id: 1, drug_name: name, drug_class: null, start_date: start, end_date: end, total_days: 1 });

afterEach(() => resetStores());

describe("LinkStudiesDialog", () => {
  it("distinguishes same-name records, lists both sources and cancels without linking", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    route("get", "/api/workspace/patients", () => ok([rosterPatient({ id: 7 }), rosterPatient({ id: 8 })]));
    const requests = route("post", "/api/imaging/studies/bulk-link", () => ok({ linked: 2 }));
    renderWithProviders(<LinkStudiesDialog studyIds={[11, 12]} studies={[study(11, "2026-03-01"), study(12, "2026-04-01")]} onClose={onClose} />);
    expect(await screen.findByRole("option", { name: "Ashdown, Wren · MRN SYN-8" })).toBeVisible();
    expect(screen.getAllByText("Now linked to Ashdown, Wren · MRN SYN-7.")).toHaveLength(2);
    expect(screen.getByText(/Study 11 · Mar 1, 2026/)).toBeVisible();
    expect(screen.getByText(/Study 12 · Apr 1, 2026/)).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Patient"), "8");
    expect(screen.getByRole("region", { name: "Destination record" })).toHaveTextContent("MRN SYN-8");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(requests).toHaveLength(0);
  });

  it("blocks a partial batch when the refreshed worklist no longer has every study", async () => {
    route("get", "/api/workspace/patients", () => ok([rosterPatient({ id: 7 })]));
    renderWithProviders(<LinkStudiesDialog studyIds={[11, 12]} studies={[study(11, "2026-03-01")]} onClose={vi.fn()} />);
    await userEvent.selectOptions(screen.getByLabelText("Patient"), await screen.findByRole("option", { name: /SYN-7/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("The selected studies changed");
    expect(screen.getByRole("button", { name: "Link" })).toBeDisabled();
  });
});

describe("ImagingCourse", () => {
  it("keeps overlapping treatments and same-day studies on separate keyboard targets", () => {
    renderWithProviders(<ImagingCourse personId={7}
      studies={[timelineStudy(1, "2026-01-01"), timelineStudy(2, "2026-01-01")]}
      drugs={[drug("Imatinib", "2026-02-01", null), drug("Imatinib", "2026-02-02", "2026-02-02")]} />);
    const studies = screen.getAllByRole("link");
    const treatments = screen.getAllByRole("img", { name: /Imatinib/ });
    expect(studies.map(item => item.style.top)).toEqual(["1px", "29px"]);
    expect(treatments.map(item => item.style.top)).toEqual(["1px", "29px"]);
    expect(treatments[1]).toHaveStyle({ width: "26px" });
    expect(treatments[1].firstElementChild).toHaveStyle({ width: "0px" });
    fireEvent.focus(treatments[1]);
    expect(screen.getByText("Feb 2, 2026 to Feb 2, 2026")).toBeVisible();
    fireEvent.keyDown(treatments[1], { key: "Escape" });
    expect(screen.queryByText("Feb 2, 2026 to Feb 2, 2026")).not.toBeInTheDocument();
  });

  it("puts one modality on one lane, whatever its code, and ties each study to its page", () => {
    renderWithProviders(<ImagingCourse personId={7} drugs={[drug("Doxorubicin", "2026-02-01", null)]} studies={[timelineStudy(1, "2026-01-01", { modality: "MR", measurement_count: 1 }), timelineStudy(2, "2026-07-01", { modality: "MRI" }), timelineStudy(3, null)]} />);
    expect(screen.getAllByText("MRI")).toHaveLength(1);
    // A study without a date cannot be placed.
    const marks = screen.getAllByRole("link");
    expect(marks.map((mark) => [mark.getAttribute("aria-label"), mark.getAttribute("href")])).toEqual([
      ["Study 1, Jan 1, 2026, Chest, 1 measurement", "/imaging/studies/1"], ["Study 2, Jul 1, 2026, Chest", "/imaging/studies/2"],
    ]);
    expect(parseFloat(marks[0].style.left)).toBeLessThan(parseFloat(marks[1].style.left));
    const start = screen.getByRole("img", { name: "Doxorubicin, Feb 1, 2026, end date unknown" });
    expect(start.firstElementChild).toHaveClass("course-start");
    expect(screen.getByText("Treatment start, end date unknown")).toBeVisible();
  });

  it("explains a mark on focus, and lists undated studies in the table", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ImagingCourse personId={7} drugs={[drug("Imatinib", "2026-02-01", "2026-03-01")]} studies={[timelineStudy(1, "2026-01-01"), timelineStudy(3, null)]} />);
    fireEvent.focus(screen.getByRole("link"));
    expect(screen.getByText("Jan 1, 2026, Chest")).toBeInTheDocument();
    fireEvent.blur(screen.getByRole("link"));
    expect(screen.queryByText("Jan 1, 2026, Chest")).not.toBeInTheDocument();
    fireEvent.mouseEnter(screen.getByRole("img", { name: /Imatinib/ }));
    expect(screen.getByText("Feb 1, 2026 to Mar 1, 2026")).toBeInTheDocument();
    fireEvent.mouseLeave(screen.getByRole("img", { name: /Imatinib/ }));
    fireEvent.focus(screen.getByRole("img", { name: /Imatinib/ }));
    expect(screen.getByText("Feb 1, 2026 to Mar 1, 2026")).toBeInTheDocument();
    fireEvent.blur(screen.getByRole("img", { name: /Imatinib/ }));
    expect(screen.queryByText("Feb 1, 2026 to Mar 1, 2026")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show as table" }));
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent))).toEqual([
      ["CT", "Study 1", "Jan 1, 2026"], ["CT", "Study 3", "Undated"], ["Treatment", "Imatinib", "Feb 1, 2026 to Mar 1, 2026"],
    ]);
  });
});

describe("StudyBrowser", () => {
  beforeEach(() => {
    route("get", "/api/imaging/studies/:id/measurements", ({ path }) => ok(path.includes("/1/") ? [{ id: 1, study_id: 1, measurement_type: "longest_diameter", measurement_name: "longest_diameter", value_as_number: 24.5, unit: "mm", target_lesion_number: 1, source: "computed" }] : []));
  });

  it("compares two studies in time order, whichever was ticked first", async () => {
    route("get", "/api/workspace/patients", () => ok([rosterPatient({ id: 7 })]));
    const user = userEvent.setup();
    renderWithProviders(<StudyBrowser personId={7} studies={[study(3, "2026-05-01"), study(2, "2026-03-01"), study(1, "2026-01-01")]} />);
    const compare = screen.getByRole("button", { name: "Compare studies" });
    await user.click(screen.getByLabelText("Compare Study 2, Mar 1, 2026"));
    expect(compare).toBeDisabled();
    await user.click(screen.getByLabelText("Compare Study 3, May 1, 2026"));
    // The third choice drops the first.
    await user.click(screen.getByLabelText("Compare Study 1, Jan 1, 2026"));
    expect(screen.getByLabelText("Compare Study 2, Mar 1, 2026")).not.toBeChecked();
    await user.click(compare);
    const panel = within(screen.getByRole("region", { name: "Study comparison" }));
    expect(panel.getByText("120 days apart")).toBeInTheDocument();
    const names = () => panel.getAllByText(/^(Earlier|Later):/).map((node) => node.textContent);
    expect(names()).toEqual(["Earlier: Study 1", "Later: Study 3"]);
    expect(await panel.findByText("24.5 mm, AI or computed")).toBeInTheDocument();
    expect(await panel.findByText("No measurement is recorded for this study.")).toBeInTheDocument();
    await user.click(panel.getByRole("button", { name: "Swap sides" }));
    expect(names()).toEqual(["Later: Study 3", "Earlier: Study 1"]);
    await user.click(panel.getByRole("button", { name: "Close comparison" }));
    expect(screen.queryByRole("region", { name: "Study comparison" })).not.toBeInTheDocument();
  });

  it("filters by modality under one name and shows older studies on request", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 14 }, (_, index) => study(index + 1, "2026-01-01", { modality: index === 0 ? "MR" : index === 1 ? "MRI" : "CT" }));
    renderWithProviders(<StudyBrowser personId={7} studies={many} />);
    const rows = () => within(screen.getByRole("table")).getAllByRole("row").length - 1;
    expect(rows()).toBe(12);
    await user.click(screen.getByRole("button", { name: "Show 2 older" }));
    expect(rows()).toBe(14);
    await user.click(screen.getByRole("button", { name: "MRI (2)" }));
    expect(rows()).toBe(2);
    await user.click(screen.getByRole("button", { name: "MRI (2)" }));
    expect(rows()).toBe(14);
  });
});

describe("RecordResponseDialog", () => {
  beforeEach(() => {
    route("get", "/api/workspace/patients", () => ok([rosterPatient({ id: 7 })]));
  });
  const studies = [timelineStudy(1, "2026-01-01"), timelineStudy(2, "2026-06-01")];

  it("works out both percentage changes and records a clinician's reading", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const posts = route("post", "/api/imaging/patients/7/response-assessments", (_, count) => (count === 1 ? fail(422, "Invalid", { current_study_id: ["The studies must belong to this patient."] }) : ok({ id: 1 }, 201)));
    renderWithProviders(<RecordResponseDialog personId={7} studies={studies} onClose={onClose} />);
    expect(await screen.findByText(/MRN SYN-7/)).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Response"), "PD");
    await user.type(screen.getByLabelText("Baseline sum (mm)"), "60");
    await user.type(screen.getByLabelText("Smallest sum (mm)"), "45");
    await user.type(screen.getByLabelText("Current sum (mm)"), "55");
    await user.click(screen.getByLabelText(/I confirm this assessment/));
    await user.click(screen.getByRole("button", { name: "Save assessment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The studies must belong to this patient.");
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Save assessment" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(posts[1].body).toEqual({
      criteria_type: "recist", response_category: "PD", assessment_date: "2026-06-01", baseline_study_id: 1, current_study_id: 2, baseline_value: 60, nadir_value: 45, current_value: 55,
      percent_change_from_baseline: -8.33, percent_change_from_nadir: 22.22, is_confirmed: true,
    });
  });

  it("refuses one study as both baseline and follow-up, and never divides by zero", async () => {
    const user = userEvent.setup();
    const posts = route("post", "/api/imaging/patients/7/response-assessments", () => ok({ id: 1 }, 201));
    renderWithProviders(<RecordResponseDialog personId={7} studies={studies} onClose={vi.fn()} />);
    await user.selectOptions(screen.getByLabelText("Response"), "NE");
    await user.selectOptions(screen.getByLabelText("Follow-up study"), "1");
    expect(screen.getByText("Choose two different studies.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save assessment" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Follow-up study"), "2");
    await user.type(screen.getByLabelText("Baseline sum (mm)"), "0");
    await user.type(screen.getByLabelText("Current sum (mm)"), "5");
    await user.click(screen.getByRole("button", { name: "Save assessment" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].body).not.toHaveProperty("percent_change_from_baseline");
    expect(posts[0].body).toMatchObject({ baseline_value: 0, current_value: 5, is_confirmed: false });
  });
});

describe("PatientImagingTimeline", () => {
  it.each(["timeline", "studies"])("withholds history when the %s response belongs to another patient", async (mismatch) => {
    route("get", "/api/imaging/patients/7/timeline", () => ok({ person: { person_id: mismatch === "timeline" ? 8 : 7 } } as never));
    route("get", "/api/imaging/patients/7/studies", () => ok([study(1, "2026-01-01", { person_id: mismatch === "studies" ? 8 : 7 })] as never));
    renderWithProviders(<PatientImagingHistory personId={7} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load this patient's imaging history.");
    expect(screen.queryByText("Studies and treatment")).not.toBeInTheDocument();
  });

  it("returns to page one when the filter changes, and opens a patient's history", async () => {
    const user = userEvent.setup();
    route("get", "/api/workspace/patients", () => ok([rosterPatient({ id: 7 })]));
    const lists = route("get", "/api/imaging/patients", ({ query }) => paged([
      { person_id: 7, first_name: "Wren", last_name: "Ashdown", date_of_birth: null, gender: "F", study_count: 3 },
    ], { page: Number(query.page), per_page: 25, last_page: 3, total: 60 }));
    const summary = { total_studies: 2, modalities: ["MR", "MRI"], date_range: { first: "2024-01-01", last: "2026-01-01" }, total_measurements: 4, measurement_types: [], total_drugs: 1, imaging_span_days: 731 };
    const timelines = route("get", "/api/imaging/patients/7/timeline", (_, count) => (count === 1 ? fail(500) : ok({ person: { person_id: 7 }, studies: [timelineStudy(1, "2024-01-01"), timelineStudy(2, "2026-01-01")], drug_exposures: [], measurements: [], summary } as never)));
    route("get", "/api/imaging/patients/7/studies", () => ok([study(2, "2026-01-01"), study(1, "2024-01-01")] as never));
    route("get", "/api/imaging/patients/7/measurements", () => ok([]));
    route("get", "/api/imaging/patients/7/response-assessments", () => ok([]));
    renderWithProviders(<><Where /><PatientImagingTimeline /></>);
    await user.click(await screen.findByRole("button", { name: "Next" }));
    await screen.findByText("Page 2 of 3");
    await user.selectOptions(screen.getByLabelText("Fewest studies"), "5 or more studies");
    await screen.findByText("Page 1 of 3");
    expect(lists.map(({ query }) => [query.min_studies, query.page])).toEqual([["2", "1"], ["2", "2"], ["5", "1"]]);
    expect(screen.getByRole("cell", { name: "Not recorded" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ashdown, Wren · MRN SYN-7" }));
    expect(screen.getByLabelText("Address")).toHaveTextContent("patient=7");
    await user.click(await screen.findByRole("button", { name: /retry|try again/i }));
    const figure = async (label: string) => (await screen.findByText(label, { selector: ".figure-label" })).previousElementSibling?.textContent;
    expect(await figure("Modalities")).toBe("1");
    expect(await figure("Years followed")).toBe("2.0");
    expect(timelines).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Choose another patient" }));
    expect(await screen.findByLabelText("Fewest studies")).toBeInTheDocument();
  });
});
