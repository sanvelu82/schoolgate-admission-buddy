import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const requestFeeBillOtp = vi.fn();
const confirmFeeBillChange = vi.fn();
const checkBillNumberExists = vi.fn();

vi.mock("@/lib/feeService", () => ({
  requestFeeBillOtp: (...a: unknown[]) => requestFeeBillOtp(...a),
  confirmFeeBillChange: (...a: unknown[]) => confirmFeeBillChange(...a),
  checkBillNumberExists: (...a: unknown[]) => checkBillNumberExists(...a),
  describeFeeError: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/lib/authService", () => ({
  authService: { getUser: () => ({ displayName: "Test Staff", email: "staff@test.local", role: "Staff" }) },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

// input-otp relies on browser APIs jsdom lacks.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
document.elementFromPoint ??= () => null;

import FeeBillChangeDialog from "@/components/fees/FeeBillChangeDialog";

const bill = {
  id: "bill1", billNumber: "5001", billDate: "2026-12-01", regNo: "TEST-001", studentName: "Test Student",
  className: "5", section: "A", academicDue: 10000, busDue: 2000, academicPaid: 1000, busPaid: 500,
  totalPaid: 1500, totalDue: 12000, balanceAmount: 10500, paymentMode: "cash" as const, notes: "",
};

describe("FeeBillChangeDialog", () => {
  // input-otp never clears its last timer (50 ms); one set now runs after it, so none fires once the page is gone.
  afterAll(() => new Promise((done) => setTimeout(done, 50)));

  beforeEach(() => {
    requestFeeBillOtp.mockReset().mockResolvedValue({ otpId: "otp1", ttlSeconds: 60 });
    confirmFeeBillChange.mockReset().mockResolvedValue(undefined);
    checkBillNumberExists.mockReset().mockImplementation(async (n: string) => n === "5003");
  });

  it("edit: a bill number already used by another bill is flagged and blocks Send OTP", async () => {
    render(<FeeBillChangeDialog bill={bill} action="edit" onClose={vi.fn()} />);
    const numberInput = screen.getByDisplayValue("5001");
    // Same number as this bill (even written differently) is not checked.
    fireEvent.change(numberInput, { target: { value: "BL-05001" } });
    expect(screen.queryByText(/checking bill number/i)).not.toBeInTheDocument();

    fireEvent.change(numberInput, { target: { value: "5003" } });
    expect(await screen.findByText(/already used by another bill/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /send otp/i })).toBeDisabled();
    expect(checkBillNumberExists).toHaveBeenCalledWith("5003");

    fireEvent.change(numberInput, { target: { value: "5010" } });
    expect(await screen.findByText(/bill number is free/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /send otp/i }));
    await waitFor(() => expect(requestFeeBillOtp).toHaveBeenCalledTimes(1));
  });

  it("edit: sends OTP, shows countdown, then submits OTP with the edited amounts", async () => {
    const onClose = vi.fn();
    render(<FeeBillChangeDialog bill={bill} action="edit" onClose={onClose} />);

    fireEvent.change(screen.getByDisplayValue("1000"), { target: { value: "2000" } });
    fireEvent.click(screen.getByRole("button", { name: /send otp/i }));
    await waitFor(() => expect(requestFeeBillOtp).toHaveBeenCalledWith("bill1", "edit", "Test Staff (staff@test.local)"));
    expect(await screen.findByText(/\d+s left/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /resend in/i })).toBeDisabled();

    const verify = screen.getByRole("button", { name: /verify & save/i });
    expect(verify).toBeDisabled();
    fireEvent.change(document.querySelector("input[autocomplete='one-time-code'], input[data-input-otp]")!, { target: { value: "123456" } });
    await waitFor(() => expect(verify).not.toBeDisabled());
    fireEvent.click(verify);

    await waitFor(() => expect(confirmFeeBillChange).toHaveBeenCalledTimes(1));
    expect(confirmFeeBillChange.mock.calls[0][0]).toMatchObject({
      otpId: "otp1", otp: "123456", billId: "bill1", action: "edit",
      changes: { academicPaid: 2000, busPaid: 500, billNumber: "5001", billDate: "2026-12-01", paymentMode: "cash" },
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("delete: Send OTP clicked twice only requests one OTP", async () => {
    let resolve!: (v: unknown) => void;
    requestFeeBillOtp.mockReturnValue(new Promise((r) => { resolve = r; }));
    render(<FeeBillChangeDialog bill={bill} action="delete" onClose={vi.fn()} />);
    const send = screen.getByRole("button", { name: /send otp/i });
    fireEvent.click(send);
    fireEvent.click(send);
    resolve({ otpId: "otp1", ttlSeconds: 60 });
    expect(await screen.findByRole("button", { name: /verify & delete/i })).toBeInTheDocument();
    expect(requestFeeBillOtp).toHaveBeenCalledTimes(1);
  });

  it("edit: blocks amounts exceeding academicMax or busMax", () => {
    render(<FeeBillChangeDialog bill={bill} action="edit" academicMax={5000} busMax={2000} onClose={vi.fn()} />);
    fireEvent.change(screen.getByDisplayValue("1000"), { target: { value: "6000" } });
    expect(screen.getByText(/cannot exceed the balance/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /send otp/i })).toBeDisabled();
  });
});
