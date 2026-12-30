import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RecordSpectrum, SpectrumStrip } from "../RecordSpectrum";
import { monthIndex } from "../spectrum";

const activity = { condition: { "2015-04": 3, "2024-12": 1 }, visit: { "2024-11": 12 } };

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("RecordSpectrum", () => {
  it("draws nothing for a record without dates", () => {
    const { container } = render(<RecordSpectrum activity={{}} title="Record" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("describes the picture in words and switches from three years to the whole record", async () => {
    render(<RecordSpectrum activity={activity} title="Record" />);
    expect(screen.getByRole("img")).toHaveAccessibleName("Records from Before Jan 2022 to Dec 2024: 4 problems, 12 visits");
    await userEvent.click(screen.getByRole("button", { name: "All time" }));
    expect(screen.getByRole("img").getAttribute("aria-label")).toMatch(/^Records from Apr 2015 to May 2015 to/);
    expect(screen.getByRole("button", { name: "All time" })).toHaveAttribute("aria-pressed", "true");
  });

  it("lists only the periods that hold records in the table", async () => {
    render(<RecordSpectrum activity={activity} title="Record" />);
    await userEvent.click(screen.getByRole("button", { name: "Show as table" }));
    const table = within(screen.getByRole("region", { name: "Record table" }));
    const rows = table.getAllByRole("row").map((r) => [...r.children].map((c) => c.textContent));
    expect(rows).toEqual([["Period", "Problems", "Visits"], ["Before Jan 2022", "3", ""], ["Nov 2024", "", "12"], ["Dec 2024", "1", ""]]);
    await userEvent.click(screen.getByRole("button", { name: "Show chart" }));
    expect(screen.getByRole("img")).toBeInTheDocument();
  });

  it("opens the lane that was chosen and prefers the record count over the dated count", async () => {
    const onLane = vi.fn();
    render(<RecordSpectrum activity={activity} title="Record" onLane={onLane} counts={{ visit: 1500 }} />);
    expect(screen.getByRole("button", { name: /Problems/ })).toHaveTextContent("4");
    await userEvent.click(screen.getByRole("button", { name: /Visits.*1,500/ }));
    expect(onLane).toHaveBeenCalledExactlyOnceWith("visit");
  });

  it("tells what the period under the pointer holds", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 0, 370, 50));
    const { container } = render(<RecordSpectrum activity={activity} title="Record" />);
    const plot = container.querySelector(".spectrum-plot") as HTMLElement;
    const tip = () => container.querySelector(".spectrum-tip")?.textContent;
    fireEvent.pointerMove(plot, { clientX: 101 });
    expect(tip()).toBe("Before Jan 20223Problems");
    fireEvent.pointerMove(plot, { clientX: 100 + 355 });
    expect(tip()).toBe("Nov 202412Visits");
    fireEvent.pointerMove(plot, { clientX: 100 + 200 });
    expect(tip()).toMatch(/No records$/);
    fireEvent.pointerMove(plot, { clientX: 9000 });
    expect(tip()).toBe("Dec 20241Problems");
    fireEvent.pointerLeave(plot);
    expect(tip()).toBeUndefined();
  });

  it("labels each year once on the axis", () => {
    const { container } = render(<RecordSpectrum activity={{ visit: { "2022-01": 1, "2024-12": 1 } }} title="Record" />);
    expect([...container.querySelectorAll(".spectrum-axis span")].map((s) => s.textContent)).toEqual(["2022", "2023", "2024"]);
  });
});

describe("SpectrumStrip", () => {
  it("says so when a record has no dates", () => {
    render(<SpectrumStrip activity={{}} />);
    expect(screen.getByText("No dated records")).toBeInTheDocument();
  });

  it("places a record in the lane row and month column it belongs to", () => {
    const { container } = render(<SpectrumStrip activity={{ medication: { "2024-06": 5 } }} end={monthIndex("2024-12")} />);
    const marks = container.querySelectorAll("rect");
    expect(marks).toHaveLength(1);
    expect(marks[0].parentElement).toHaveClass("lane-medication");
    expect(Number(marks[0].getAttribute("x"))).toBeCloseTo(29 * 10 + 0.75);
    expect(marks[0]).toHaveAttribute("y", "4");
  });
});
