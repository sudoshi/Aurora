import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, localIso, ok, route } from "@/test/api";
import { createMockUser } from "@/test/factories";
import { renderWithProviders, resetStores } from "@/test/utils";
import { useAuthStore } from "@/stores/authStore";
import { ImagingCriteriaTab } from "../ImagingCriteriaTab";

const criterion = (id: number, name: string, created_by: number, definition: object) => ({ id, name, created_by, criteria_type: "modality", criteria_definition: definition, description: null, is_shared: id === 2, created_at: localIso(2026, 4, 2) });

describe("ImagingCriteriaTab", () => {
  beforeEach(() => useAuthStore.setState({ user: createMockUser({ id: 1, roles: ["clinician"], permissions: [] }), token: "t", isAuthenticated: true }));
  afterEach(() => resetStores());

  it("words each kind of criterion and saves its definition", async () => {
    const user = userEvent.setup();
    route("get", "/api/imaging/criteria", () => ok([]));
    const posts = route("post", "/api/imaging/criteria", (_, count) => ok(criterion(count, "Saved", 1, {}) as never, 201));
    renderWithProviders(<ImagingCriteriaTab />);
    const kind = (name: RegExp) => user.click(within(screen.getByRole("group", { name: "Kind of criterion" })).getByRole("button", { name }));
    const save = () => screen.getByRole("button", { name: "Save criterion" });

    await kind(/Measured feature/);
    expect(save()).toBeDisabled();
    await user.type(screen.getByLabelText("Feature"), "Tumor volume");
    await user.selectOptions(screen.getByLabelText("Comparison"), "Less than");
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "2.5" } });
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "cm3" } });
    await user.click(screen.getByLabelText("Exclude patients who match"));
    expect(screen.getByText("Reads as: Exclude: Tumor volume < 2.5 cm3")).toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].body).toEqual({
      name: "Exclude: Tumor volume < 2.5 cm3", criteria_type: "quantitative", is_shared: false,
      criteria_definition: { type: "quantitative", label: "Exclude: Tumor volume < 2.5 cm3", featureName: "Tumor volume", operator: "lt", value: 2.5, unit: "cm3", exclude: true },
    });

    await waitFor(() => expect(screen.queryByLabelText("Feature")).not.toBeInTheDocument());
    await kind(/AI classification/);
    await user.type(screen.getByLabelText("Classification"), "Malignant");
    fireEvent.change(screen.getByLabelText("Lowest confidence (%)"), { target: { value: "120" } });
    expect(save()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Lowest confidence (%)"), { target: { value: "65" } });
    await user.type(screen.getByLabelText("Name"), "Likely malignant");
    await user.click(screen.getByLabelText("Share with everyone in this workspace"));
    await user.click(save());
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1].body).toMatchObject({ name: "Likely malignant", is_shared: true, criteria_definition: { classificationLabel: "Malignant", minConfidence: 0.65 } });

    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveValue(""));
    await kind(/Radiation dose/);
    fireEvent.change(screen.getByLabelText("Highest dose (Gy)"), { target: { value: "0" } });
    expect(save()).toBeDisabled();
    await kind(/Body part/);
    await user.selectOptions(screen.getByLabelText("Body part"), "Liver");
    expect(screen.getByText("Reads as: Liver")).toBeInTheDocument();
  });

  it("requires a name and a JSON object for a written definition", async () => {
    const user = userEvent.setup();
    route("get", "/api/imaging/criteria", () => ok([]));
    const posts = route("post", "/api/imaging/criteria", () => fail(422, "Unknown modality."));
    renderWithProviders(<ImagingCriteriaTab />);
    await user.click(screen.getByRole("button", { name: "JSON" }));
    const text = screen.getByLabelText("Definition JSON");
    fireEvent.change(text, { target: { value: "[1]" } });
    await user.click(screen.getByRole("button", { name: "Save criterion" }));
    expect(screen.getByRole("alert")).toHaveTextContent("must be a JSON object");
    fireEvent.change(text, { target: { value: '{"modality":"ZZ"}' } });
    await user.click(screen.getByRole("button", { name: "Save criterion" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Give the criterion a name.");
    expect(posts).toHaveLength(0);
    await user.type(screen.getByLabelText("Name"), "Odd");
    await user.click(screen.getByRole("button", { name: "Save criterion" }));
    expect(await screen.findByText("Unknown modality.")).toBeInTheDocument();
    expect(posts[0].body).toEqual({ name: "Odd", criteria_type: "modality", criteria_definition: { modality: "ZZ" }, is_shared: false });
  });

  it("lets only the author delete, after a confirmation", async () => {
    const user = userEvent.setup();
    let rows = [criterion(1, "Mine", 1, { label: "CT" }), criterion(2, "Theirs", 9, { modality: "MR", sites: ["LIVER"] })];
    route("get", "/api/imaging/criteria", () => ok(rows as never));
    const deletes = route("delete", "/api/imaging/criteria/1", () => { rows = rows.slice(1); return ok(null); });
    renderWithProviders(<ImagingCriteriaTab />);
    expect(await screen.findByText('Modality: modality: MR, sites: ["LIVER"]')).toBeInTheDocument();
    expect(screen.getByText("Apr 2, 2026, not shared")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete Theirs" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete Mine" }));
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(deletes).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Delete Mine" }));
    await user.click(screen.getByRole("button", { name: "Delete criterion" }));
    await waitFor(() => expect(screen.queryByText("Mine")).not.toBeInTheDocument());
  });
});
