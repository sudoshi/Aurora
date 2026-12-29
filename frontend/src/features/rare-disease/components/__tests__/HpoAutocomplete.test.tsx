import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { axe } from "vitest-axe";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { HpoAutocomplete } from "../HpoAutocomplete";

afterEach(() => {
  vi.unstubAllEnvs();
  resetStores();
  server.resetHandlers();
});

describe("HpoAutocomplete", () => {
  it("shows results, supports ArrowDown + Enter keyboard selection, and fires onSelect", async () => {
    server.use(
      http.get("/api/hpo/search", () =>
        HttpResponse.json({
          success: true,
          data: [
            { id: "HP:0001250", label: "Seizure", definition: null, synonyms: [] },
            { id: "HP:0001251", label: "Ataxia", definition: null, synonyms: [] },
          ],
        }),
      ),
    );
    const onSelect = vi.fn();
    const { container } = renderWithProviders(<HpoAutocomplete onSelect={onSelect} />);

    const input = screen.getByRole("combobox", { name: /hpo term/i });
    fireEvent.change(input, { target: { value: "se" } });

    await screen.findByRole("option", { name: /Seizure/ });
    expect(input).toHaveAttribute("aria-expanded", "true");

    const axeResults = await axe(container);
    expect(axeResults.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: /Ataxia/ })).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(onSelect).toHaveBeenCalledWith(
        expect.objectContaining({ id: "HP:0001251", label: "Ataxia" }),
      ),
    );
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("closes suggestions on Escape and via explicit close button", async () => {
    server.use(
      http.get("/api/hpo/search", () =>
        HttpResponse.json({
          success: true,
          data: [{ id: "HP:0001250", label: "Seizure", definition: null, synonyms: [] }],
        }),
      ),
    );
    renderWithProviders(<HpoAutocomplete onSelect={vi.fn()} />);

    const input = screen.getByRole("combobox", { name: /hpo term/i });
    fireEvent.change(input, { target: { value: "seizure" } });
    await screen.findByRole("option", { name: /Seizure/ });

    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();

    // Re-open on focus and close via explicit close button
    fireEvent.focus(input);
    await screen.findByRole("option", { name: /Seizure/ });
    fireEvent.click(screen.getByRole("button", { name: /close hpo suggestions/i }));
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("distinguishes API errors from no matches and supports retry", async () => {
    let attempts = 0;
    server.use(
      http.get("/api/hpo/search", () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ message: "Search down" }, { status: 500 });
        }
        return HttpResponse.json({ success: true, data: [] });
      }),
    );

    renderWithProviders(<HpoAutocomplete onSelect={vi.fn()} />);
    const input = screen.getByRole("combobox", { name: /hpo term/i });
    fireEvent.change(input, { target: { value: "ataxia" } });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /unable to search hpo terms/i,
    );
    expect(screen.queryByText(/no matches/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText(/no matches/i)).toBeInTheDocument();
  });

  it("explains the offline example set, shows the exact HPO release acknowledgement in synthetic beta, and displays matching synonyms below official names", async () => {
    vi.stubEnv("VITE_SYNTHETIC_BETA", "true");
    server.use(
      http.get("/api/hpo/search", ({ request }) => {
        const q = new URL(request.url).searchParams.get("q") ?? "";
        if (q.toLowerCase().includes("epilep")) {
          return HttpResponse.json({
            success: true,
            data: [
              {
                id: "HP:0001250",
                label: "Seizure",
                definition: null,
                synonyms: ["Epileptic seizure", "Fits"],
              },
            ],
          });
        }
        return HttpResponse.json({ success: true, data: [] });
      }),
    );

    renderWithProviders(<HpoAutocomplete onSelect={vi.fn()} />);
    expect(
      screen.getByText(/small offline example hpo set/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/HP:0001250/)).toBeInTheDocument();
    expect(screen.getByText(/Seizure/)).toBeInTheDocument();
    expect(
      screen.getByText(/This service is using the Human Phenotype Ontology \(release 2026-12-09\)\. Find out more at/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "http://www.human-phenotype-ontology.org" }),
    ).toHaveAttribute("href", "http://www.human-phenotype-ontology.org");

    const input = screen.getByRole("combobox", { name: /hpo term/i });
    fireEvent.change(input, { target: { value: "epilep" } });
    expect(await screen.findByText("Synonym: Epileptic seizure")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "zzzz" } });
    expect(
      await screen.findByText(/no matches in the offline example set/i),
    ).toBeInTheDocument();
  });

  it("does not query for inputs shorter than 2 chars", async () => {
    renderWithProviders(<HpoAutocomplete onSelect={vi.fn()} />);
    fireEvent.change(screen.getByRole("combobox", { name: /hpo term/i }), {
      target: { value: "s" },
    });
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  });
});
