import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Route, Routes } from "react-router-dom";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import { CreateOdysseyDialog } from "../CreateOdysseyDialog";

afterEach(() => resetStores());

const patient = { id: 12, first_name: "Tessa", last_name: "Velorin", mrn: "CX-SUR-003" };

describe("CreateOdysseyDialog", () => {
  it("creates an odyssey for the preset patient and opens it", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    let sent: unknown;
    server.use(http.post("/api/patients/12/odysseys", async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json({ success: true, data: { id: 31, patient_id: 12 } }, { status: 201 });
    }));
    renderWithProviders(
      <Routes>
        <Route path="/" element={<CreateOdysseyDialog open onClose={onClose} patient={patient} />} />
        <Route path="/odysseys/:id" element={<p>Odyssey page</p>} />
      </Routes>,
      { initialRoute: "/" },
    );

    expect(screen.getByText("Tessa Velorin · MRN CX-SUR-003")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
    expect(screen.queryByPlaceholderText("Name or MRN")).toBeNull();
    expect(screen.getByRole("button", { name: "Create odyssey" })).toBeDisabled();

    await user.type(screen.getByLabelText("Title"), "Unexplained ataxia");
    await user.click(screen.getByRole("button", { name: "Create odyssey" }));

    expect(await screen.findByText("Odyssey page")).toBeInTheDocument();
    expect(sent).toEqual({ title: "Unexplained ataxia" });
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the form and explains a failure", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/patients/12/odysseys", () => HttpResponse.json({ message: "Server error" }, { status: 500 })));
    renderWithProviders(<CreateOdysseyDialog open onClose={vi.fn()} patient={patient} />);
    await user.type(screen.getByLabelText("Title"), "Unexplained ataxia");
    await user.click(screen.getByRole("button", { name: "Create odyssey" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByLabelText("Title")).toHaveValue("Unexplained ataxia");
  });
});
