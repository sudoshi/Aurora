import { afterEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, ok, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { MeasurementTrends } from "../MeasurementTrends";

const row = (id: number, date: string, value: number, extra: Record<string, unknown> = {}) => ({
  id, study_id: id, person_id: 7, series_id: null, measurement_type: "longest_diameter", measurement_name: "Longest diameter", value_as_number: value, unit: "mm",
  body_site: "LIVER", laterality: null, algorithm_name: null, confidence: null, source: "clinician", created_by: null, measured_at: null,
  is_target_lesion: true, target_lesion_number: 1, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
  study: { id, study_date: date, modality: "CT", body_part_examined: "LIVER" }, ...extra,
});
const URL = "/api/imaging/patients/7/measurements";
const figures = () => screen.getAllByRole("figure").map((f) => f.querySelector("figcaption")?.textContent);

afterEach(() => resetStores());

describe("MeasurementTrends", () => {
  it("draws each lesion alone, with its change since the first value", async () => {
    route("get", URL, () => ok([
      row(2, "2026-04-01", 30), row(1, "2026-01-01", 40), row(3, "2026-01-01", 10, { target_lesion_number: 2 }), row(4, "2026-04-01", 12, { target_lesion_number: 2, source: "computed" }),
      row(5, "2026-04-01", 6.25, { measurement_type: "suvmax", measurement_name: "suvmax", unit: "SUV", target_lesion_number: null }),
    ]));
    renderWithProviders(<MeasurementTrends personId={7} />);
    await screen.findByText("1 value measured once");
    expect(figures()).toEqual(["Longest diameter 130 mm, -25%", "Longest diameter 2 AI12 mm, +20%"]);
    expect(screen.getByText("SUVmax, liver: 6.25 SUV, Apr 1, 2026")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show as table" }));
    const rows = within(screen.getByRole("region", { name: "Measurements by date" })).getAllByRole("row").slice(1).map((r) => [...r.children].map((c) => c.textContent));
    expect(rows).toEqual([
      ["Longest diameter 1", "Jan 1, 2026", "40 mm", "Recorded"], ["Longest diameter 1", "Apr 1, 2026", "30 mm", "Recorded"],
      ["Longest diameter 2", "Jan 1, 2026", "10 mm", "Includes AI values"], ["Longest diameter 2", "Apr 1, 2026", "12 mm", "Includes AI values"],
      ["SUVmax, liver", "Apr 1, 2026", "6.25 SUV", "Recorded"],
    ]);
  });

  it("asks the server for one type and site, and keeps the lesion numbers", async () => {
    route("get", URL, () => ok([
      row(1, "2026-01-01", 40), row(2, "2026-04-01", 30), row(3, "2026-04-01", 9, { body_site: "LUNG", target_lesion_number: 2 }),
      row(4, "2026-04-01", 7, { measurement_type: "suvmax", measurement_name: "suvmax", unit: "SUV" }),
    ]));
    const trend = (id: number, date: string, value: number) => ({ measurement_id: id, study_id: id, date, study_date: date, measurement_type: "longest_diameter", measurement_name: "Longest diameter", value, value_numeric: value, unit: "mm", body_site: "LIVER", is_target_lesion: true, measured_at: null });
    const asked = route("get", `${URL}/trends`, () => ok([trend(1, "2026-01-01", 40), trend(2, "2026-04-01", 30)]));
    renderWithProviders(<MeasurementTrends personId={7} />);
    const type = await screen.findByLabelText("Measurement type");
    expect(screen.queryByLabelText("Body site")).not.toBeInTheDocument();
    await userEvent.selectOptions(type, "longest_diameter");
    await userEvent.selectOptions(await screen.findByLabelText("Body site"), "LIVER");
    await waitFor(() => expect(asked.at(-1)?.query).toEqual({ measurement_type: "longest_diameter", body_site: "LIVER" }));
    await waitFor(() => expect(figures()).toEqual(["Longest diameter 130 mm, -25%"]));
    await userEvent.selectOptions(type, "suvmax");
    await waitFor(() => expect(asked.at(-1)?.query).toEqual({ measurement_type: "suvmax" }));
  });

  it("shows nine charts first and the rest on request", async () => {
    route("get", URL, () => ok(Array.from({ length: 11 }, (_, i) => [row(i * 2 + 1, "2026-01-01", 10, { target_lesion_number: i + 1 }), row(i * 2 + 2, "2026-02-01", 11, { target_lesion_number: i + 1 })]).flat()));
    renderWithProviders(<MeasurementTrends personId={7} />);
    const more = await screen.findByRole("button", { name: "Show 2 more" });
    expect(screen.getAllByRole("figure")).toHaveLength(9);
    await userEvent.click(more);
    expect(screen.getAllByRole("figure")).toHaveLength(11);
    expect(screen.queryByRole("button", { name: /more$/ })).not.toBeInTheDocument();
  });

  it("tells an empty record from one that failed to load", async () => {
    let down = true;
    route("get", URL, () => (down ? fail(500) : ok([])));
    renderWithProviders(<MeasurementTrends personId={7} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load the measurements.");
    expect(screen.queryByText(/No measurement is recorded/)).not.toBeInTheDocument();
    down = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/No measurement is recorded/)).toBeInTheDocument();
  });
  it("does not join values from different body sites", async () => {
    route("get", URL, () => ok([
      row(1, "2026-01-01", 40, { target_lesion_number: null }), row(2, "2026-04-01", 10, { target_lesion_number: null, body_site: "LUNG" }),
    ]));
    renderWithProviders(<MeasurementTrends personId={7} />);
    expect(await screen.findByText("2 values measured once")).toBeInTheDocument();
  });
});
