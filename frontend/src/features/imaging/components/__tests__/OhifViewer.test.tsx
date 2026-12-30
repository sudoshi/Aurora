import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, waitFor, fireEvent, act } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { renderWithProviders, resetStores } from "@/test/utils";
import OhifViewer from "../OhifViewer";
import { validateOhifMeasurement } from "../ohifMeasurement";

afterEach(() => {
  vi.useRealTimers();
  resetStores();
  server.resetHandlers();
});

function postFromIframe(iframe: HTMLIFrameElement, data: unknown, origin = window.location.origin) {
  const evt = new MessageEvent("message", {
    data,
    origin,
    source: iframe.contentWindow,
  });
  window.dispatchEvent(evt);
}

describe("OhifViewer session handshake & measurement hardening", () => {
  it("mounts the OHIF iframe after POST /api/imaging/viewer-session returns 204", async () => {
    let sessionCalls = 0;
    server.use(
      http.post("/api/imaging/viewer-session", () => {
        sessionCalls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithProviders(
      <OhifViewer studyInstanceUid="1.2.840.113619.2.55.3" studyId={5} />,
    );

    await waitFor(() => {
      const iframe = screen.getByTitle("OHIF DICOM Viewer");
      expect(iframe).toHaveAttribute(
        "src",
        "/ohif/viewer?StudyInstanceUIDs=1.2.840.113619.2.55.3",
      );
    });
    expect(sessionCalls).toBe(1);
  });

  it("displays 'Imaging viewer is not connected' without mounting iframe on 404", async () => {
    server.use(
      http.post("/api/imaging/viewer-session", () =>
        HttpResponse.json({ message: "Not connected" }, { status: 404 }),
      ),
    );

    renderWithProviders(
      <OhifViewer studyInstanceUid="1.2.840.113619.2.55.3" studyId={5} />,
    );

    await waitFor(() =>
      expect(
        screen.getByText(/Imaging viewer is not connected/i),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByTitle("OHIF DICOM Viewer")).not.toBeInTheDocument();
  });

  it("validates OHIF measurements: refuses missing/zero/non-finite values, unrecognized units, and 2D area-as-tumor_volume", () => {
    expect(validateOhifMeasurement({ uid: "1", length: 24.5, unit: "mm" })).toEqual({
      ok: true,
      data: {
        measurement_type: "longest_diameter",
        measurement_name: "[OHIF] Length",
        value_as_number: 24.5,
        unit: "mm",
      },
    });

    // Missing length / zero / negative / NaN
    expect(validateOhifMeasurement({ uid: "2" }).ok).toBe(false);
    expect(validateOhifMeasurement({ uid: "3", length: 0, unit: "mm" }).ok).toBe(false);
    expect(validateOhifMeasurement({ uid: "4", length: -5, unit: "mm" }).ok).toBe(false);
    expect(validateOhifMeasurement({ uid: "5", length: Number.NaN, unit: "mm" }).ok).toBe(false);

    // Unrecognized or missing unit
    expect(validateOhifMeasurement({ uid: "6", length: 12, unit: "px" }).ok).toBe(false);
    expect(validateOhifMeasurement({ uid: "7", length: 12 }).ok).toBe(false);

    // Never saves 2D area as tumor_volume
    const areaRes = validateOhifMeasurement({ uid: "8", area: 145.2, unit: "mm2" });
    expect(areaRes.ok).toBe(false);
    if (!areaRes.ok) {
      expect(areaRes.reason).toMatch(/2D area/i);
    }
  });

  it("ignores cross-origin and non-iframe postMessages, retains failed saves for retry without duplicating successes", async () => {
    const createdPayloads: Array<{ measurement_name: string; value_as_number: number; unit: string }> = [];
    let failSecond = true;

    server.use(
      http.post("/api/imaging/viewer-session", () => new HttpResponse(null, { status: 204 })),
      http.post("/api/imaging/studies/5/measurements", async ({ request }) => {
        const body = (await request.json()) as {
          measurement_name: string;
          value_as_number: number;
          unit: string;
        };
        if (body.measurement_name.includes("Lesion B") && failSecond) {
          return HttpResponse.json({ message: "Temporary error" }, { status: 500 });
        }
        createdPayloads.push(body);
        return HttpResponse.json({ data: { id: createdPayloads.length, ...body } }, { status: 201 });
      }),
    );

    renderWithProviders(
      <OhifViewer studyInstanceUid="1.2.840.113619.2.55.3" studyId={5} />,
    );

    const iframe = (await screen.findByTitle("OHIF DICOM Viewer")) as HTMLIFrameElement;

    // Cross-origin message ignored
    act(() => {
      postFromIframe(
        iframe,
        { type: "ohif:measurement:added", payload: { uid: "evil", length: 50, unit: "mm" } },
        "https://evil.example",
      );
      // Wrong source (window itself, not iframe.contentWindow) ignored
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "ohif:measurement:added", payload: { uid: "wrong-src", length: 50, unit: "mm" } },
          origin: window.location.origin,
          source: window,
        }),
      );
    });
    expect(screen.queryByRole("button", { name: /save/i })).not.toBeInTheDocument();

    // Missing length & 2D area from valid iframe are refused
    act(() => {
      postFromIframe(iframe, {
        type: "ohif:measurement:added",
        payload: { uid: "bad-zero", length: null, unit: "mm" },
      });
    });
    expect(screen.getByRole("status")).toHaveTextContent(/refused measurement/i);
    expect(screen.queryByRole("button", { name: /save/i })).not.toBeInTheDocument();

    act(() => {
      postFromIframe(iframe, {
        type: "ohif:measurement:added",
        payload: { uid: "bad-area", area: 88, unit: "mm2" },
      });
    });
    expect(screen.getByRole("status")).toHaveTextContent(/2d area/i);

    // Two valid length measurements from exact active iframe
    act(() => {
      postFromIframe(iframe, {
        type: "ohif:measurement:added",
        payload: { uid: "m-1", label: "Lesion A", length: 18.4, unit: "mm" },
      });
      postFromIframe(iframe, {
        type: "ohif:measurement:added",
        payload: { uid: "m-2", label: "Lesion B", length: 11.2, unit: "mm" },
      });
    });

    const saveBtn = screen.getByRole("button", { name: /save 2 measurements/i });
    fireEvent.click(saveBtn);

    // First succeeds, second fails and is retained for retry
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/failed to save 1 measurement/i);
    });
    expect(createdPayloads).toHaveLength(1);
    expect(createdPayloads[0].measurement_name).toBe("[OHIF] Lesion A");
    expect(screen.getByRole("button", { name: /retry save 1 measurement/i })).toBeInTheDocument();

    // Retry saves ONLY Lesion B without duplicating Lesion A
    failSecond = false;
    fireEvent.click(screen.getByRole("button", { name: /retry save 1 measurement/i }));
    await waitFor(() => {
      expect(screen.getByText(/2 saved/i)).toBeInTheDocument();
    });
    expect(createdPayloads).toHaveLength(2);
    expect(createdPayloads.map((p) => p.measurement_name)).toEqual([
      "[OHIF] Lesion A",
      "[OHIF] Lesion B",
    ]);
  });

  it("rejects another study's measurement and clears pending data when the patient or study changes", async () => {
    server.use(http.post("/api/imaging/viewer-session", () => new HttpResponse(null, { status: 204 })));
    const view = (personId: number, studyId = 5) => (
      <OhifViewer studyInstanceUid={`2.25.${studyId}`} studyId={studyId} personId={personId}
        patientLabel={`River Bell · MRN SYN-${personId}`} studyLabel="Synthetic CT" />
    );
    const { rerender } = renderWithProviders(view(7));
    const send = (frame: HTMLIFrameElement, uid: string) => act(() => postFromIframe(frame, {
      type: "ohif:measurement:added", payload: { uid: "m-1", length: 10, unit: "mm", StudyInstanceUID: uid },
    }));
    const first = (await screen.findByTitle("OHIF DICOM Viewer")) as HTMLIFrameElement;
    send(first, "2.25.99");
    expect(screen.getByRole("status")).toHaveTextContent(/study does not match/);
    expect(screen.queryByRole("button", { name: /save/i })).not.toBeInTheDocument();
    send(first, "2.25.5");
    expect(screen.getByRole("button", { name: /Save 1 measurement/i }))
      .toHaveAccessibleDescription(/MRN SYN-7.*Synthetic CT.*2.25.5/);

    rerender(view(8));
    const linked = (await screen.findByTitle("OHIF DICOM Viewer")) as HTMLIFrameElement;
    expect(first).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /save/i })).not.toBeInTheDocument();
    send(linked, "2.25.5");
    expect(screen.getByRole("button", { name: /Save 1 measurement/i })).toHaveAccessibleDescription(/MRN SYN-8/);
    rerender(view(8, 6));
    expect(await screen.findByTitle("OHIF DICOM Viewer")).toHaveAttribute("src", "/ohif/viewer?StudyInstanceUIDs=2.25.6");
    expect(linked).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /save/i })).not.toBeInTheDocument();
  });

  it("retains an edit made during a save, without queuing an identical repeat event", async () => {
    const sent: number[] = [];
    let finish!: () => void;
    const saving = new Promise<void>((resolve) => { finish = resolve; });
    server.use(
      http.post("/api/imaging/viewer-session", () => new HttpResponse(null, { status: 204 })),
      http.post("/api/imaging/studies/5/measurements", async ({ request }) => {
        const body = (await request.json()) as { value_as_number: number };
        sent.push(body.value_as_number);
        await saving;
        return HttpResponse.json({ data: { id: sent.length, ...body } }, { status: 201 });
      }),
    );
    renderWithProviders(<OhifViewer studyInstanceUid="2.25.5" studyId={5} />);
    const frame = (await screen.findByTitle("OHIF DICOM Viewer")) as HTMLIFrameElement;
    const update = (length: number) => act(() => postFromIframe(frame, {
      type: "ohif:measurement:updated", payload: { uid: "m-1", length, unit: "mm" },
    }));
    update(18);
    fireEvent.click(screen.getByRole("button", { name: /Save 1 measurement/i }));
    await waitFor(() => expect(sent).toEqual([18]));
    expect(screen.getByRole("button", { name: /Saving/i })).toBeDisabled();
    update(21);
    finish();
    fireEvent.click(await screen.findByRole("button", { name: /Save 1 measurement/i }));
    update(21);
    expect(await screen.findByText("2 saved")).toBeInTheDocument();
    expect(sent).toEqual([18, 21]);
    expect(screen.queryByRole("button", { name: /Save 1 measurement/i })).not.toBeInTheDocument();
  });

  it("surfaces unreachable timeout overlay with Retry Viewer button when iframe never loads", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server.use(
      http.post("/api/imaging/viewer-session", () => new HttpResponse(null, { status: 204 })),
    );

    renderWithProviders(
      <OhifViewer
        studyInstanceUid="1.2.840.113619.2.55.3"
        studyId={5}
        loadTimeoutMs={500}
      />,
    );

    await screen.findByTitle("OHIF DICOM Viewer");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });

    expect(screen.getByRole("alert")).toHaveTextContent(/unreachable or timed out/i);
    const retryBtn = screen.getByRole("button", { name: /retry viewer/i });
    fireEvent.click(retryBtn);
    expect(screen.getByText(/loading ohif viewer/i)).toBeInTheDocument();
  });
});
