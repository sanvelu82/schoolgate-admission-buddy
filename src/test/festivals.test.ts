import { describe, expect, it } from "vitest";
import {
  activeFestivalsForWeb,
  buildPresetDraft,
  FESTIVAL_PRESETS,
  festivalStatus,
  MAX_INLINE_LOTTIE_BYTES,
  parseFestivalConfig,
  resolveFestivalThemeInfo,
  serializeFestivalConfig,
  validateFestivalItem,
  validateLottieJson,
  type FestivalItem,
} from "@/lib/festivalLogic";

describe("festivalLogic", () => {
  it("parses and round-trips festival config identically to Flutter schema", () => {
    const raw = {
      birthdayEnabled: false,
      items: [
        {
          id: "diwali_2027",
          title: "Happy Diwali!",
          message: "Festival of lights",
          startDate: "2027-10-29",
          endDate: "2027-10-30",
          enabled: true,
          effectType: "fireworks",
          colors: ["#ff9900", "EC4899"],
          accentColor: "#EA580C",
          placement: "both",
          audience: "all",
          lottieUrl: "https://cdn.example.com/diwali.json",
          lottieJson: "",
          stickerUrl: "",
        },
        {
          id: "",
          title: "Invalid empty id should drop",
          startDate: "2027-01-01",
          endDate: "2027-01-01",
        },
      ],
    };

    const parsed = parseFestivalConfig(raw);
    expect(parsed.birthdayEnabled).toBe(false);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].colors).toEqual(["#FF9900", "#EC4899"]);

    const serialized = serializeFestivalConfig(parsed);
    expect(serialized.birthdayEnabled).toBe(false);
    expect(serialized.items[0].accentColor).toBe("#EA580C");
  });

  it("computes lifecycle status and active items accurately", () => {
    const base: Omit<FestivalItem, "id" | "startDate" | "endDate" | "enabled"> = {
      title: "Test",
      message: "",
      effectType: "confetti",
      colors: ["#6E5DEF"],
      placement: "both",
      audience: "all",
      lottieUrl: "",
      lottieJson: "",
      stickerUrl: "",
    };

    const ref = new Date(2027, 0, 15); // 2027-01-15
    const active: FestivalItem = { ...base, id: "a", startDate: "2027-01-14", endDate: "2027-01-16", enabled: true };
    const upcoming: FestivalItem = { ...base, id: "b", startDate: "2027-01-26", endDate: "2027-01-26", enabled: true };
    const ended: FestivalItem = { ...base, id: "c", startDate: "2027-01-01", endDate: "2027-01-01", enabled: true };
    const disabled: FestivalItem = { ...base, id: "d", startDate: "2027-01-14", endDate: "2027-01-16", enabled: false };

    expect(festivalStatus(active, ref)).toBe("active");
    expect(festivalStatus(upcoming, ref)).toBe("upcoming");
    expect(festivalStatus(ended, ref)).toBe("ended");
    expect(festivalStatus(disabled, ref)).toBe("disabled");

    const actives = activeFestivalsForWeb(
      { birthdayEnabled: true, items: [active, upcoming, ended, disabled] },
      ref
    );
    expect(actives.map((i) => i.id)).toEqual(["a"]);
  });

  it("validates Lottie JSON structure and inline size limits", () => {
    expect(validateLottieJson("not json").ok).toBe(false);
    expect(validateLottieJson('{"hello": 1}').ok).toBe(false);

    const valid = JSON.stringify({ w: 200, h: 200, fr: 30, op: 60, layers: [] });
    const okRes = validateLottieJson(valid);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.compact).toBe(valid);
      expect(okRes.byteLength).toBeLessThan(100);
    }

    const oversized = JSON.stringify({
      w: 200,
      h: 200,
      fr: 30,
      op: 60,
      layers: [],
      pad: "x".repeat(MAX_INLINE_LOTTIE_BYTES + 200),
    });
    const draft = buildPresetDraft(FESTIVAL_PRESETS[0], new Date(2027, 0, 10));
    draft.lottieJson = oversized;
    expect(validateFestivalItem(draft)).toContain("KB");
  });

  it("builds presets with next occurrence date range", () => {
    const pongal = FESTIVAL_PRESETS.find((p) => p.key === "pongal")!;
    const beforePongal = buildPresetDraft(pongal, new Date(2027, 0, 10));
    expect(beforePongal.startDate).toBe("2027-01-14");
    expect(beforePongal.endDate).toBe("2027-01-16");

    const afterPongal = buildPresetDraft(pongal, new Date(2027, 0, 20));
    expect(afterPongal.startDate).toBe("2028-01-14");
    expect(afterPongal.endDate).toBe("2028-01-16");
  });

  it("resolves mobile scene themes consistently with Flutter app", () => {
    expect(resolveFestivalThemeInfo({ id: "p1", title: "Happy Pongal!", message: "", effectType: "petals" })).toEqual({
      key: "pongal",
      label: "Pongal",
      hasBundledArt: true,
    });
    expect(resolveFestivalThemeInfo({ id: "d1", title: "Happy Diwali!", message: "", effectType: "fireworks" }).key).toBe("diwali");
    expect(resolveFestivalThemeInfo({ id: "r1", title: "Republic Day", message: "", effectType: "tricolor" }).key).toBe("republic");
    expect(resolveFestivalThemeInfo({ id: "c1", title: "Merry Christmas!", message: "", effectType: "snow" }).key).toBe("christmas");
    expect(resolveFestivalThemeInfo({ id: "e1", title: "Eid Mubarak!", message: "", effectType: "stars" })).toEqual({
      key: "eid",
      label: "Eid (Crescent Glow)",
      hasBundledArt: false,
    });
    expect(resolveFestivalThemeInfo({ id: "t1", title: "Happy Teachers' Day!", message: "", effectType: "petals" }).key).toBe("teachersDay");
    expect(resolveFestivalThemeInfo({ id: "b1", title: "Happy Birthday, Aarav!", message: "", effectType: "balloons" }).key).toBe("birthday");
    expect(resolveFestivalThemeInfo({ id: "n1", title: "Happy New Year!", message: "", effectType: "fireworks" }).key).toBe("newYear");
  });
});
