import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { hasPickup } from "../../functions/src/schoolProfileLogic";

// Firebase is offline here and nobody is signed in.
vi.mock("@/lib/firebase", async () => {
  const { initializeApp } = await import("firebase/app");
  const { disableNetwork, getFirestore } = await import("firebase/firestore");
  const db = getFirestore(initializeApp({ projectId: "demo-test", apiKey: "fake" }, crypto.randomUUID()));
  await disableNetwork(db);
  return { db, auth: {}, rtdb: {}, cloudFunctions: {} };
});
vi.mock("@/lib/authService", () => ({
  authService: { getValidatedUser: async () => null, onAuthStateChange: () => () => {} },
}));
vi.mock("@/pages/Login", () => ({ default: () => "login page" }));

async function menuUrls(projectId: string) {
  vi.resetModules();
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", projectId);
  const { navGroups } = await import("@/components/navigation");
  return navGroups.flatMap((g) => g.items.map((i) => i.url));
}

describe("pickup is for Sri Vinayaga Vidyalaya only", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it("goes by the Firebase project", () => {
    expect(hasPickup("agenticai-recuitment")).toBe(true);
    for (const other of ["abc-school", "", null, undefined]) expect(hasPickup(other)).toBe(false);
  });

  it("is in our menu and not in another school's, which keeps everything else", async () => {
    const ours = await menuUrls("agenticai-recuitment");
    const theirs = await menuUrls("abc-school");
    expect(ours).toContain("/pickup");
    expect(theirs).toEqual(ours.filter((u) => u !== "/pickup"));
  });

  it.each([
    ["agenticai-recuitment", "login page"],
    ["abc-school", "Page Not Found"],
  ])("opening the address directly at %s shows: %s", async (projectId, text) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.resetModules();
    vi.stubEnv("VITE_FIREBASE_PROJECT_ID", projectId);
    window.history.pushState({}, "", "/pickup");
    const { default: App } = await import("@/App");
    const { container } = render(createElement(App));
    await waitFor(() => expect(container.textContent).toContain(text));
  }, 30_000);
});
