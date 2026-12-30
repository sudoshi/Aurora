import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, ok, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { PatientAutocomplete } from "../PatientAutocomplete";

const patients = [
  { id: 11, mrn: "SYN-11", first_name: "Wren", last_name: "Ashdown" },
  { id: 12, mrn: "SYN-12", first_name: "Wrenna", last_name: "Bexley" },
  { id: 13, mrn: "SYN-13", first_name: "Kester", last_name: "Lowe" },
];

describe("PatientAutocomplete", () => {
  beforeEach(() => {
    route("get", "/api/patients/search", ({ query }) => ok(patients.filter((p) => `${p.first_name} ${p.last_name}`.toLowerCase().includes(query.q.toLowerCase()))));
  });
  afterEach(() => resetStores());

  it("chooses the highlighted patient with the keyboard", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderWithProviders(<PatientAutocomplete onSelect={onSelect} ariaLabel="Patient" />);
    const input = screen.getByRole("combobox", { name: "Patient" });
    await user.type(input, "wren");
    expect(await screen.findAllByRole("option")).toHaveLength(2);
    await user.keyboard("{End}{ArrowDown}");
    expect(screen.getByRole("option", { name: /Bexley, Wrenna/ })).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: /Bexley, Wrenna/ }).id);
    await user.keyboard("{Home}{ArrowDown}{ArrowUp}{Enter}");
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(11, expect.objectContaining({ mrn: "SYN-11" }));
    expect(input).toHaveValue("Wren Ashdown · MRN SYN-11");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("accepts a patient number, but not zero, and not where numbers are excluded", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const { unmount } = renderWithProviders(<PatientAutocomplete onSelect={onSelect} ariaLabel="Patient" />);
    await user.type(screen.getByRole("combobox"), "0{Enter}");
    expect(onSelect).not.toHaveBeenCalled();
    await user.clear(screen.getByRole("combobox"));
    await user.type(screen.getByRole("combobox"), "42{Enter}");
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(42);
    unmount();
    renderWithProviders(<PatientAutocomplete onSelect={onSelect} ariaLabel="Patient" allowNumericId={false} />);
    await user.type(screen.getByRole("combobox"), "42");
    expect(await screen.findByText("No matching patients found.")).toBeInTheDocument();
  });

  it("closes on Escape and outside clicks, and empties after a choice when asked", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderWithProviders(<><PatientAutocomplete onSelect={onSelect} ariaLabel="Patient" clearOnSelect /><p>Elsewhere</p></>);
    await user.type(screen.getByRole("combobox"), "wren");
    await screen.findAllByRole("option");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.type(screen.getByRole("combobox"), "n");
    await user.click(await screen.findByRole("option", { name: /Wrenna/ }));
    expect(onSelect).toHaveBeenCalledWith(12, expect.anything());
    expect(screen.getByRole("combobox")).toHaveValue("");
    await user.type(screen.getByRole("combobox"), "wren");
    await user.click(screen.getByText("Elsewhere"));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("says a failed search failed, instead of showing no match", async () => {
    const user = userEvent.setup();
    route("get", "/api/patients/search", (_, count) => (count === 1 ? fail(500) : ok([patients[2]])));
    renderWithProviders(<PatientAutocomplete onSelect={vi.fn()} ariaLabel="Patient" />);
    await user.type(screen.getByRole("combobox"), "kest");
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to search patients right now.");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("option", { name: /Lowe, Kester/ })).toBeInTheDocument();
  });
  it("does not choose a patient from the previous search", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderWithProviders(<PatientAutocomplete onSelect={onSelect} ariaLabel="Patient" />);
    await user.type(screen.getByRole("combobox"), "wren");
    await screen.findAllByRole("option");
    await user.clear(screen.getByRole("combobox"));
    await user.type(screen.getByRole("combobox"), "kester{Enter}");
    await waitFor(() => expect(screen.getByRole("combobox")).toBeInTheDocument());
    expect(onSelect.mock.calls.map(([id]) => id as number)).not.toContain(11);
  });
});
