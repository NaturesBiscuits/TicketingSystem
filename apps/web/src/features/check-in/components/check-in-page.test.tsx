import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createTestWrapper } from "@/test/test-provider";

const mocks = vi.hoisted(() => ({
  scan: vi.fn(),
  getSummary: vi.fn(),
  getOrganizerEvents: vi.fn(),
}));
vi.mock("@/services", () => ({
  dataSource: "supabase",
  checkInService: { scan: mocks.scan, getSummary: mocks.getSummary },
  eventsService: { getOrganizerEvents: mocks.getOrganizerEvents },
}));

import { CheckInPage } from "./check-in-page";

const result = (gate: string, admitted: boolean) => ({
  result: admitted ? "ADMITTED" : "ALREADY_USED",
  gate,
  scannedAt: "2026-11-18T11:42:00.000Z",
  ticketId: "t1",
  seat: { section: "Floor", row: "A", number: "3" },
  usedAt: "2026-11-18T11:42:00.000Z",
  usedGate: "Gate A",
});

describe("door check-in", () => {
  it("races the same pass at two gates and shows one admission", async () => {
    mocks.getOrganizerEvents.mockResolvedValue([
      {
        id: "e1",
        title: "AFTER HOURS",
        startsAt: "2026-12-01T11:00:00.000Z",
        status: "PUBLISHED",
      },
    ]);
    mocks.getSummary.mockResolvedValue({
      issued: 1,
      checkedIn: 0,
      refused: 0,
      recent: [],
    });
    mocks.scan.mockImplementation(
      async (_event: string, _code: string, gate: string) =>
        result(gate, gate === "Gate A"),
    );
    render(<CheckInPage />, { wrapper: createTestWrapper().wrapper });
    fireEvent.change(await screen.findByLabelText("Entry code"), {
      target: { value: "TKT1.abc.def" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Race two gates/ }));
    await waitFor(() => expect(mocks.scan).toHaveBeenCalledTimes(2));
    expect(mocks.scan).toHaveBeenCalledWith("e1", "TKT1.abc.def", "Gate A");
    expect(mocks.scan).toHaveBeenCalledWith("e1", "TKT1.abc.def", "Gate B");
    expect(
      await screen.findByRole("heading", { name: "WELCOME IN." }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "ALREADY CHECKED IN." }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Let in at Gate A/)).toBeInTheDocument();
  });
});
