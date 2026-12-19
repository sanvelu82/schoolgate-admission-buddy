import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/authService", () => ({ authService: { logout: vi.fn() } }));
vi.mock("@/lib/schoolProfileService", () => ({
  useSchoolProfile: () => ({ name: "Test School", logoUrl: "/school-logo.png" }),
}));
// licenseService pulls in Firebase; the notice only needs the pure helpers.
vi.mock("@/lib/licenseService", async () => await import("../../functions/src/licenseLogic"));

import { LicenseBanner, PausedScreen } from "@/components/license/LicenseNotice";
import { licenseStatus, normalizeLicense } from "../../functions/src/licenseLogic";

const DAY = 86_400_000;
const NOW = Date.UTC(2027, 0, 15);

describe("LicenseBanner", () => {
  it("shows nothing while far from the end date", () => {
    const s = licenseStatus(normalizeLicense({ plan: "paid", validUntil: NOW + 90 * DAY }, "x"), NOW);
    const { container } = render(<LicenseBanner status={s} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("warns in the last 30 days", () => {
    const s = licenseStatus(normalizeLicense({ plan: "trial", validUntil: NOW + 5 * DAY }, "x"), NOW);
    render(<LicenseBanner status={s} />);
    expect(screen.getByRole("status")).toHaveTextContent("Your free trial ends on");
  });
});

describe("PausedScreen", () => {
  it("manual pause shows the reason and the seller contact", () => {
    const license = normalizeLicense(
      { plan: "paid", paused: true, pauseReason: "Payment pending", support: { name: "Danube Support", phone: "+91 90000 00000" } },
      "x",
    );
    render(<PausedScreen status={licenseStatus(license, NOW)} license={license} />);
    expect(screen.getByRole("heading", { name: "Service paused" })).toBeInTheDocument();
    expect(screen.getByText("Payment pending")).toBeInTheDocument();
    expect(screen.getByText("Danube Support")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /90000/ })).toHaveAttribute("href", "tel:+919000000000");
  });

  it("ended subscription", () => {
    const license = normalizeLicense({ plan: "paid", validUntil: NOW - 30 * DAY }, "x");
    render(<PausedScreen status={licenseStatus(license, NOW)} license={license} />);
    expect(screen.getByRole("heading", { name: "Subscription ended" })).toBeInTheDocument();
  });
});
