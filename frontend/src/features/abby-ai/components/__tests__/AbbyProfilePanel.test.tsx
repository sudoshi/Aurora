import { afterEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fail, ok, route } from "@/test/api";
import { renderWithProviders, resetStores } from "@/test/utils";
import { AbbyProfilePanel } from "../AbbyProfilePanel";

const saved = { id: 1, user_id: 1, research_interests: ["Sarcoma"], expertise_domains: { Oncology: 0.8, Radiology: 0.3 }, interaction_preferences: { verbosity: "terse" }, frequently_used: [] };
// A new account has empty JSON arrays where a filled profile has objects.
const empty = { user_id: 1, research_interests: [], expertise_domains: [], interaction_preferences: [], frequently_used: [] };

describe("AbbyProfilePanel", () => {
  afterEach(() => resetStores());

  it("shows the nearest level and answer length, and saves the edited profile", async () => {
    const user = userEvent.setup();
    let current: Record<string, unknown> = saved;
    route("get", "/api/abby/profile", () => ok(current as never));
    const puts = route("put", "/api/abby/profile", ({ body }) => { current = { ...saved, ...(body as object) }; return ok(current as never); });
    renderWithProviders(<AbbyProfilePanel />);
    expect(await screen.findByLabelText("Level in Oncology")).toHaveDisplayValue("Experienced");
    expect(screen.getByLabelText("Level in Radiology")).toHaveDisplayValue("Learning");
    expect(screen.getByRole("button", { name: "Short" })).toHaveAttribute("aria-pressed", "true");

    await user.type(screen.getByLabelText("Add an interest"), "  Sarcoma {Enter}");
    expect(screen.getAllByRole("button", { name: "Remove Sarcoma" })).toHaveLength(1);
    await user.type(screen.getByLabelText("Add an interest"), "Lynch syndrome{Enter}");
    await user.click(screen.getByRole("button", { name: "Remove Sarcoma" }));
    await user.type(screen.getByLabelText("Add a field"), "Genetics{Enter}");
    await user.selectOptions(screen.getByLabelText("Level in Oncology"), "Expert");
    await user.click(screen.getByRole("button", { name: "Remove Radiology" }));
    await user.click(screen.getByRole("button", { name: "Detailed" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(puts[0].body).toEqual({ research_interests: ["Lynch syndrome"], expertise_domains: { Oncology: 1, Genetics: 0.5 }, interaction_preferences: { verbosity: "verbose" } });
  });

  it("clears the profile only after a second confirmation", async () => {
    const user = userEvent.setup();
    let current: object = saved;
    route("get", "/api/abby/profile", () => ok(current as never));
    const resets = route("post", "/api/abby/profile/reset", () => { current = empty; return ok(null); });
    renderWithProviders(<AbbyProfilePanel />);
    await user.click(await screen.findByRole("button", { name: "Reset profile" }));
    await user.click(screen.getByRole("button", { name: "Keep" }));
    expect(resets).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Reset profile" }));
    await user.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(screen.queryByText("Sarcoma")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Standard" })).toHaveAttribute("aria-pressed", "true");
  });

  it("stops at the server's limit of twenty interests, and shows a refusal", async () => {
    const user = userEvent.setup();
    route("get", "/api/abby/profile", () => ok({ ...empty, research_interests: Array.from({ length: 20 }, (_, index) => `Topic ${index}`) }));
    route("put", "/api/abby/profile", () => fail(422, "Invalid expertise domain."));
    renderWithProviders(<AbbyProfilePanel />);
    expect(await screen.findByLabelText("Add an interest")).toBeDisabled();
    expect(screen.getByLabelText("Add a field")).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid expertise domain.");
  });

  it("offers a retry when the profile does not load", async () => {
    const user = userEvent.setup();
    route("get", "/api/abby/profile", (_, count) => (count === 1 ? fail(500) : ok(empty)));
    renderWithProviders(<AbbyProfilePanel />);
    await screen.findByText("Unable to load your Abby profile.");
    await user.click(screen.getByRole("button", { name: /retry|try again/i }));
    expect(await screen.findByLabelText("Add an interest")).toBeInTheDocument();
  });
});
