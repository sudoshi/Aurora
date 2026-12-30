import { afterEach, describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { renderWithProviders, resetStores } from "@/test/utils";
import { handbookPages } from "../content";
import { CapabilitiesPage } from "../pages/CapabilitiesPage";
import { HandbookPage } from "../pages/HandbookPage";

const open = (route: string) => renderWithProviders(
  <Routes><Route path="/capabilities" element={<CapabilitiesPage />} /><Route path="/handbook" element={<HandbookPage />} /><Route path="/handbook/:id" element={<HandbookPage />} /></Routes>,
  { initialRoute: route },
);

afterEach(() => resetStores());

describe("CapabilitiesPage", () => {
  it("lists every capability with its documentation and filters them", async () => {
    open("/capabilities");
    const count = handbookPages.filter((p) => p.section !== "Orientation").length;
    expect(screen.getAllByRole("link", { name: /^How it works/ })).toHaveLength(count);
    await userEvent.type(screen.getByLabelText("Search capabilities"), "response assessment");
    expect(screen.getByRole("heading", { name: "Response assessment" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^How it works/ }).length).toBeLessThan(count);
    await userEvent.type(screen.getByLabelText("Search capabilities"), "zzz");
    expect(screen.getByText("No capability matches.")).toBeInTheDocument();
  });

  it("does not offer administration pages to someone who cannot open them", () => {
    open("/capabilities");
    const page = handbookPages.find((p) => p.route?.startsWith("/admin"));
    expect(page).toBeDefined();
    expect(screen.getByRole("heading", { name: page!.title })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: `Open ${page!.title}` })).not.toBeInTheDocument();
  });
});

describe("HandbookPage", () => {
  it("shows an article and searches the full text", async () => {
    open("/handbook/response-assessment");
    expect(await screen.findByRole("heading", { level: 1, name: "Response assessment" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Method" })).toHaveAttribute("id", "method");
    const contents = screen.getByRole("navigation", { name: "Handbook contents" });
    await userEvent.type(within(contents).getByLabelText("Search the handbook"), "paired-targets-nadir-v3");
    expect(within(contents).getByRole("link", { name: "Response assessment" })).toBeInTheDocument();
    expect(within(contents).queryByRole("link", { name: "Direct messages" })).not.toBeInTheDocument();
  });
});
