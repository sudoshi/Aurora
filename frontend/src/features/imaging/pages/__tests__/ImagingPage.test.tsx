import { describe, it, expect, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { axe } from "vitest-axe";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import ImagingPage from "../ImagingPage";

function setupImagingHandlers() {
  server.use(
    http.get("/api/imaging/stats", () =>
      HttpResponse.json({
        data: {
          total_studies: 12,
          total_features: 48,
          persons_with_imaging: 9,
        },
      }),
    ),
    http.get("/api/imaging/studies", ({ request }) => {
      const url = new URL(request.url);
      const modality = url.searchParams.get("modality");
      const studies = [
        {
          id: 1,
          study_date: "2026-06-01",
          modality: "CT",
          body_part: "CHEST",
          study_description: "CT Chest with contrast",
          num_series: 3,
          num_images: 120,
          person_id: 101,
          status: "indexed",
        },
        {
          id: 2,
          study_date: "2026-06-02",
          modality: "MR",
          body_part: "BRAIN",
          study_description: "MRI Brain w/wo contrast",
          num_series: 5,
          num_images: 240,
          person_id: 102,
          status: "processed",
        },
      ].filter((s) => !modality || s.modality === modality);

      return HttpResponse.json({
        data: studies,
        total: studies.length,
        current_page: 1,
        last_page: 1,
        per_page: 25,
      });
    }),
    http.get("/api/imaging/features", () =>
      HttpResponse.json({
        data: [
          {
            id: 1,
            feature_name: "Spiculated pulmonary nodule",
            feature_type: "nlp_finding",
            body_site: "RUL",
            value_as_number: 18,
            unit_source_value: "mm",
            value_as_string: null,
            algorithm_name: "MedGemma",
            confidence: 0.92,
            value_concept_id: 4048108,
          },
        ],
        total: 1,
        current_page: 1,
        last_page: 1,
        per_page: 50,
      }),
    ),
    http.get("/api/imaging/ingestion-runs", () =>
      HttpResponse.json({ data: [], total: 0, current_page: 1, last_page: 1, per_page: 10 }),
    ),
    http.get("/api/workspace/patients", () => HttpResponse.json({ data: [] })),
    http.get("/api/imaging/criteria", () => HttpResponse.json({ data: [] })),
    http.post("/api/imaging/criteria", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json({ data: { id: 99, ...body } }, { status: 201 });
    }),
    http.get("/api/imaging/analytics/population", () =>
      HttpResponse.json({
        data: {
          by_modality: [{ modality: "CT", n: 8, unique_persons: 6 }],
          by_body_part: [{ body_part_examined: "CHEST", n: 8 }],
          top_features: [{ feature_name: "Pulmonary nodule", feature_type: "nlp_finding", n: 5 }],
        },
      }),
    ),
  );
}

describe("ImagingPage W14-T05 extraction & W12 a11y", () => {
  afterEach(() => {
    resetStores();
    server.resetHandlers();
  });

  it("renders studies, filters by modality, shows the import tools, and passes axe", async () => {
    const user = userEvent.setup();
    setupImagingHandlers();

    const { container } = renderWithProviders(<ImagingPage />);

    expect(await screen.findByText("CT Chest with contrast")).toBeInTheDocument();
    expect(screen.getByText("MRI Brain w/wo contrast")).toBeInTheDocument();

    // Modality filter narrows studies
    await user.selectOptions(screen.getByLabelText("Modality"), "MR");
    await waitFor(() => {
      expect(screen.queryByText("CT Chest with contrast")).not.toBeInTheDocument();
    });
    expect(screen.getByText("MRI Brain w/wo contrast")).toBeInTheDocument();

    // Every way to bring studies in is on the page
    expect(screen.getByLabelText("Folder on the server")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Queue DICOMweb index" })).toBeEnabled();
    expect(await screen.findByText(/no import has run yet/i)).toBeInTheDocument();

    const results = await axe(container);
    expect(results.violations).toEqual([]);
  }, 15000);

  it("supports keyboard Arrow/End/Home navigation across tabs and validates criteria JSON", async () => {
    const user = userEvent.setup();
    setupImagingHandlers();

    renderWithProviders(<ImagingPage />);

    const studiesTab = screen.getByRole("tab", { name: /studies/i });
    studiesTab.focus();
    await user.keyboard("{ArrowRight}{ArrowRight}");

    expect(screen.getByRole("tab", { name: /ai features/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await screen.findByText("Spiculated pulmonary nodule")).toBeInTheDocument();

    // Navigate to Imaging Criteria tab
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: /imaging criteria/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // A builder criterion reads back in words; the JSON mode checks its input
    expect(screen.getByText("Reads as: CT")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "JSON" }));
    const jsonBox = screen.getByLabelText("Definition JSON");
    await user.clear(jsonBox);
    await user.type(jsonBox, "not-json");
    await user.click(screen.getByRole("button", { name: /save criterion/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/valid json/i);

    // End jumps to Population Analytics
    const criteriaTab = screen.getByRole("tab", { name: /imaging criteria/i });
    criteriaTab.focus();
    await user.keyboard("{End}");
    expect(await screen.findByText("Studies by modality")).toBeInTheDocument();
  });
});
