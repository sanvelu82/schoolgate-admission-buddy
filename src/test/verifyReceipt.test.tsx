import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const auth = vi.hoisted(() => ({ value: { isAuthenticated: false, loading: false, user: null } }));
const call = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));
vi.mock("firebase/functions", () => ({ httpsCallable: (_f: unknown, name: string) => (data: unknown) => call(name, data) }));
vi.mock("@/lib/firebase", () => ({ cloudFunctions: {}, db: {} }));
vi.mock("@/lib/schoolProfileService", () => ({ useSchoolProfile: () => ({ name: "Sample School", logoUrl: "" }) }));

const { default: VerifyReceipt } = await import("@/pages/VerifyReceipt");

const receipt = {
  billId: "b1", billNo: "BL-0101", date: "19 Dec 2026", time: "10:42:17 AM", year: "2026-27", studentName: "Sample Student One", regNo: "1000001",
  classSection: "VII - B", mode: "Cash", receivedBy: "Office Staff 1", items: [{ name: "Academic Fee", due: 18000, paid: 12500 }],
  due: 18000, paid: 12500, balance: 5500, notes: "", code: "K7Q2M9XD", qr: { size: 1, path: "" }, school: { name: "", tag: "", contact: [], logoUrl: "" },
};
const open = (path = "/v/K7Q2M9XD") =>
  render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/v/:code" element={<VerifyReceipt />} /></Routes></MemoryRouter>);

describe("receipt verify page", () => {
  beforeEach(() => {
    call.mockReset();
    auth.value = { isAuthenticated: false, loading: false, user: null };
  });

  it("not logged in: office use only, and the server is not even asked", () => {
    open();
    expect(screen.getByText("You don't have access to see this page")).toBeInTheDocument();
    expect(screen.getByText("It is for office use only.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Office login" })).toHaveAttribute("href", "/login?next=%2Fv%2FK7Q2M9XD");
    expect(call).not.toHaveBeenCalled();
  });

  it("logged in: shows the bill", async () => {
    auth.value.isAuthenticated = true;
    call.mockResolvedValue({ data: { status: "valid", receipt, changes: [] } });
    open("/v/k7q2-m9xd");
    expect(await screen.findByText("Bill found in the school record")).toBeInTheDocument();
    expect(screen.getByText("Sample Student One")).toBeInTheDocument();
    expect(call).toHaveBeenCalledWith("verifyFeeReceipt", { code: "K7Q2M9XD" });
  });

  it("warns about an edited bill, a deleted bill and an unknown code", async () => {
    auth.value.isAuthenticated = true;
    const change = { action: "edit", when: "20 Dec 2026, 10:30:00 AM", by: "Office Staff 2", reason: "", oldBillNo: "BL-0101", oldDate: "19 Dec 2026", oldPaid: 15500, oldMode: "Cash" };
    call.mockResolvedValueOnce({ data: { status: "valid", receipt, changes: [change] } });
    const first = open();
    expect(await screen.findByText("Bill found, and it was edited")).toBeInTheDocument();
    expect(screen.getByText(/₹15,500\.00 paid by Cash/)).toBeInTheDocument();
    first.unmount();

    call.mockResolvedValueOnce({ data: { status: "deleted", receipt, changes: [{ ...change, action: "delete" }] } });
    const second = open();
    expect(await screen.findByText("This bill was deleted")).toBeInTheDocument();
    second.unmount();

    call.mockResolvedValueOnce({ data: { status: "unknown" } });
    open();
    expect(await screen.findByText("Not a school receipt")).toBeInTheDocument();
  });

  it("a login the server does not accept sees nothing; a lost connection can be tried again", async () => {
    auth.value.isAuthenticated = true;
    call.mockRejectedValueOnce({ code: "functions/permission-denied" });
    const first = open();
    expect(await screen.findByText("You don't have access to see this page")).toBeInTheDocument();
    first.unmount();

    call.mockRejectedValueOnce({ code: "functions/internal", message: "internal" });
    open();
    expect(await screen.findByText("Could not check this receipt")).toBeInTheDocument();
    call.mockResolvedValueOnce({ data: { status: "valid", receipt, changes: [] } });
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Bill found in the school record")).toBeInTheDocument();
  });
});
