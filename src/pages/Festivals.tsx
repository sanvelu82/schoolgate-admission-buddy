import { useMemo, useRef, useState } from "react";
import {
  Cake,
  CalendarDays,
  FileCode2,
  Image as ImageIcon,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { uploadToCloudinary } from "@/lib/firestoreService";
import {
  buildPresetDraft,
  DEFAULT_COLORS_BY_EFFECT,
  FESTIVAL_EFFECT_TYPES,
  FESTIVAL_PRESETS,
  festivalStatus,
  formatYyyyMmDd,
  MAX_INLINE_LOTTIE_BYTES,
  normalizeHexColor,
  validateFestivalItem,
  validateLottieJson,
  type FestivalAudience,
  type FestivalConfig,
  type FestivalEffectType,
  type FestivalItem,
  type FestivalPlacement,
} from "@/lib/festivalLogic";
import { saveFestivalConfig, useFestivalConfig } from "@/lib/festivalService";
import { FestivalCanvasPreview } from "@/components/festivals/FestivalCanvasPreview";

function createBlankDraft(): FestivalItem {
  const today = formatYyyyMmDd(new Date());
  return {
    id: `fest_${Date.now()}`,
    title: "",
    message: "",
    startDate: today,
    endDate: today,
    enabled: true,
    effectType: "confetti",
    colors: [...DEFAULT_COLORS_BY_EFFECT.confetti],
    accentColor: "#6E5DEF",
    placement: "both",
    audience: "all",
    lottieUrl: "",
    lottieJson: "",
    stickerUrl: "",
  };
}

const EFFECT_LABELS: Record<FestivalEffectType, string> = {
  confetti: "Confetti Shower",
  fireworks: "Fireworks Bursts",
  petals: "Flower Petals",
  snow: "Gentle Snowfall",
  tricolor: "Tricolor Celebration",
  balloons: "Floating Balloons",
  stars: "Twinkling Stars",
  none: "Banner Only (No Particles)",
};

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  active: { label: "Live Today", className: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30" },
  upcoming: { label: "Scheduled", className: "bg-indigo-500/15 text-indigo-700 border-indigo-500/30" },
  ended: { label: "Ended", className: "bg-slate-500/15 text-slate-600 border-slate-500/30" },
  disabled: { label: "Paused", className: "bg-amber-500/15 text-amber-700 border-amber-500/30" },
};

const Festivals = () => {
  const { user } = useAuth();
  const config = useFestivalConfig();
  const updatedBy = user?.displayName || user?.email || "Admin";

  const [draft, setDraft] = useState<FestivalItem>(createBlankDraft);
  const [editingExistingId, setEditingExistingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<"lottie" | "sticker" | null>(null);

  const lottieFileRef = useRef<HTMLInputElement | null>(null);
  const stickerFileRef = useRef<HTMLInputElement | null>(null);

  const sortedItems = useMemo(() => {
    const rank = { active: 0, upcoming: 1, disabled: 2, ended: 3 };
    return [...config.items].sort((a, b) => {
      const sa = rank[festivalStatus(a)] ?? 4;
      const sb = rank[festivalStatus(b)] ?? 4;
      if (sa !== sb) return sa - sb;
      return a.startDate.localeCompare(b.startDate);
    });
  }, [config.items]);

  const persistConfig = async (next: FestivalConfig, successMsg: string) => {
    setSaving(true);
    try {
      await saveFestivalConfig(next, updatedBy);
      toast.success(successMsg);
    } catch (err: any) {
      toast.error(err?.message || "Failed to save festival configuration.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBirthdays = async (checked: boolean) => {
    await persistConfig(
      { ...config, birthdayEnabled: checked },
      checked ? "Student birthday celebrations enabled" : "Student birthday celebrations paused"
    );
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    const error = validateFestivalItem(draft);
    if (error) {
      toast.error(error);
      return;
    }

    const normalized: FestivalItem = {
      ...draft,
      title: draft.title.trim(),
      message: draft.message.trim(),
      endDate: (draft.endDate || draft.startDate).trim(),
      lottieUrl: draft.lottieUrl.trim(),
      lottieJson: draft.lottieJson.trim(),
      stickerUrl: draft.stickerUrl.trim(),
    };

    const nextItems = editingExistingId
      ? config.items.map((it) => (it.id === editingExistingId ? normalized : it))
      : [...config.items.filter((it) => it.id !== normalized.id), normalized];

    await persistConfig(
      { ...config, items: nextItems },
      editingExistingId ? `Updated "${normalized.title}"` : `Scheduled "${normalized.title}"`
    );
    setDraft(createBlankDraft());
    setEditingExistingId(null);
  };

  const handleToggleItem = async (id: string, enabled: boolean) => {
    const nextItems = config.items.map((it) => (it.id === id ? { ...it, enabled } : it));
    await persistConfig({ ...config, items: nextItems }, enabled ? "Festival enabled" : "Festival paused");
  };

  const handleDeleteItem = async (id: string, title: string) => {
    const nextItems = config.items.filter((it) => it.id !== id);
    if (editingExistingId === id) {
      setEditingExistingId(null);
      setDraft(createBlankDraft());
    }
    await persistConfig({ ...config, items: nextItems }, `Removed "${title}"`);
  };

  const handleApplyPreset = (presetKey: string) => {
    const preset = FESTIVAL_PRESETS.find((p) => p.key === presetKey);
    if (!preset) return;
    setEditingExistingId(null);
    setDraft(buildPresetDraft(preset));
  };

  const handleLottieFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const validated = validateLottieJson(text);
      if (!validated.ok) {
        toast.error(validated.error);
        return;
      }

      // Small valid Lottie animations (< 60 KB) store inline for zero-latency offline playback.
      if (validated.byteLength <= Math.min(60 * 1024, MAX_INLINE_LOTTIE_BYTES)) {
        setDraft((d) => ({ ...d, lottieJson: validated.compact, lottieUrl: "" }));
        toast.success(`Lottie loaded inline (${(validated.byteLength / 1024).toFixed(1)} KB) — works offline`);
        return;
      }

      if (validated.byteLength > 2 * 1024 * 1024) {
        toast.error("Lottie file is larger than 2 MB. Please use a lighter animation under 2 MB.");
        return;
      }

      setUploadingAsset("lottie");
      const dataUrl = `data:application/json;base64,${btoa(unescape(encodeURIComponent(validated.compact)))}`;
      const uploadedUrl = await uploadToCloudinary(dataUrl, `${draft.id}_lottie`, "schoolgate/festivals", "raw");
      setDraft((d) => ({ ...d, lottieUrl: uploadedUrl, lottieJson: "" }));
      toast.success("Lottie animation uploaded to CDN");
    } catch (err: any) {
      toast.error(err?.message || "Failed to load Lottie JSON");
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleStickerFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Sticker image must be under 2 MB.");
      return;
    }

    setUploadingAsset("sticker");
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Could not read image"));
        reader.readAsDataURL(file);
      });
      const url = await uploadToCloudinary(dataUrl, `${draft.id}_sticker`, "schoolgate/festivals", "image");
      setDraft((d) => ({ ...d, stickerUrl: url }));
      toast.success("Festival sticker uploaded");
    } catch (err: any) {
      toast.error(err?.message || "Failed to upload sticker");
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleEffectChange = (effect: FestivalEffectType) => {
    setDraft((d) => ({
      ...d,
      effectType: effect,
      colors: [...DEFAULT_COLORS_BY_EFFECT[effect]],
    }));
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-screen-xl mx-auto w-full">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-primary" />
            Festivals &amp; Special Days
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Schedule animated celebrations over the air — mobile users see them automatically without any app update.
          </p>
        </div>

        <Card className="border-border/80 bg-card/90 shadow-sm">
          <CardContent className="flex items-center gap-3 px-4 py-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600">
              <Cake className="h-5 w-5" />
            </div>
            <div className="mr-2">
              <p className="text-xs font-semibold leading-none">Student Birthdays</p>
              <p className="text-[11px] text-muted-foreground mt-1">
                Auto-greet parents on child&apos;s DOB
              </p>
            </div>
            <Switch
              checked={config.birthdayEnabled}
              onCheckedChange={handleToggleBirthdays}
              disabled={saving}
            />
          </CardContent>
        </Card>
      </div>

      {/* Quick Presets */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Quick Festival Templates</CardTitle>
          <CardDescription>Click a festival to pre-fill colors, greeting text, effect, and dates.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {FESTIVAL_PRESETS.map((preset) => (
            <Button
              key={preset.key}
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => handleApplyPreset(preset.key)}
            >
              <span
                className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: preset.accentColor }}
              />
              {preset.label}
            </Button>
          ))}
        </CardContent>
      </Card>

      {/* Main Editor + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>{editingExistingId ? "Edit Scheduled Festival" : "Create Festival Celebration"}</CardTitle>
                <CardDescription>Uses a single cached config read every 30 minutes across all devices.</CardDescription>
              </div>
              {editingExistingId && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setEditingExistingId(null);
                    setDraft(createBlankDraft());
                  }}
                >
                  Cancel Edit
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveDraft} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="fest-title">Greeting Title *</Label>
                  <Input
                    id="fest-title"
                    placeholder="e.g., Happy Pongal!"
                    value={draft.title}
                    onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                    required
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="fest-msg">Message</Label>
                  <Textarea
                    id="fest-msg"
                    rows={2}
                    placeholder="Short warm wish shown on Home banner & popup card..."
                    value={draft.message}
                    onChange={(e) => setDraft((d) => ({ ...d, message: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="fest-start">Start Date *</Label>
                  <Input
                    id="fest-start"
                    type="date"
                    value={draft.startDate}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        startDate: e.target.value,
                        endDate: d.endDate < e.target.value ? e.target.value : d.endDate,
                      }))
                    }
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="fest-end">End Date *</Label>
                  <Input
                    id="fest-end"
                    type="date"
                    value={draft.endDate}
                    onChange={(e) => setDraft((d) => ({ ...d, endDate: e.target.value }))}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Particle Animation Preset</Label>
                  <Select
                    value={draft.effectType}
                    onValueChange={(v) => handleEffectChange(v as FestivalEffectType)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FESTIVAL_EFFECT_TYPES.map((eff) => (
                        <SelectItem key={eff} value={eff}>
                          {EFFECT_LABELS[eff]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Placement</Label>
                  <Select
                    value={draft.placement}
                    onValueChange={(v) => setDraft((d) => ({ ...d, placement: v as FestivalPlacement }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="both">Popup + Home Banner</SelectItem>
                      <SelectItem value="banner">Home Banner Only</SelectItem>
                      <SelectItem value="popup">Popup Overlay Only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Target Audience</Label>
                  <Select
                    value={draft.audience}
                    onValueChange={(v) => setDraft((d) => ({ ...d, audience: v as FestivalAudience }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Everyone (Parents &amp; Staff)</SelectItem>
                      <SelectItem value="parents">Parents Only</SelectItem>
                      <SelectItem value="staff">Staff Only (Teachers, Drivers, Gate)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="fest-accent">Accent Color</Label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      id="fest-accent"
                      value={draft.accentColor || "#6E5DEF"}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, accentColor: normalizeHexColor(e.target.value) || "#6E5DEF" }))
                      }
                      className="h-9 w-12 cursor-pointer rounded-md border border-input bg-background p-1"
                    />
                    <Input
                      value={draft.accentColor || "#6E5DEF"}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, accentColor: e.target.value }))
                      }
                      className="font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Particle Palette Colors */}
              <div className="space-y-2">
                <Label>Particle Palette Colors</Label>
                <div className="flex flex-wrap items-center gap-2">
                  {draft.colors.map((hex, idx) => (
                    <div key={`${idx}-${hex}`} className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 bg-muted/30">
                      <input
                        type="color"
                        value={normalizeHexColor(hex) || "#6E5DEF"}
                        onChange={(e) => {
                          const val = normalizeHexColor(e.target.value) || "#6E5DEF";
                          setDraft((d) => {
                            const next = [...d.colors];
                            next[idx] = val;
                            return { ...d, colors: next };
                          });
                        }}
                        className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                      />
                      <span className="font-mono text-[11px] text-muted-foreground">{hex}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Optional Custom Media: Lottie JSON + Sticker */}
              <div className="rounded-xl border border-dashed border-border p-4 space-y-3 bg-muted/20">
                <p className="text-xs font-semibold text-foreground">
                  Optional Custom Media (Lottie Animation or Sticker)
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs">Lottie Animation (.json)</Label>
                      {(draft.lottieJson || draft.lottieUrl) && (
                        <button
                          type="button"
                          onClick={() => setDraft((d) => ({ ...d, lottieJson: "", lottieUrl: "" }))}
                          className="text-[11px] text-destructive hover:underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <input
                      ref={lottieFileRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={handleLottieFile}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full justify-start"
                      disabled={uploadingAsset !== null}
                      onClick={() => lottieFileRef.current?.click()}
                    >
                      <FileCode2 className="mr-2 h-4 w-4 text-primary" />
                      {uploadingAsset === "lottie"
                        ? "Uploading Lottie..."
                        : draft.lottieJson
                          ? `Inline Lottie (${(new TextEncoder().encode(draft.lottieJson).length / 1024).toFixed(1)} KB)`
                          : draft.lottieUrl
                            ? "CDN Lottie URL Ready"
                            : "Upload .json Lottie"}
                    </Button>
                    <Input
                      placeholder="Or paste https://...lottie.json URL"
                      value={draft.lottieUrl}
                      onChange={(e) => setDraft((d) => ({ ...d, lottieUrl: e.target.value, lottieJson: "" }))}
                      className="text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs">Sticker / Badge Image</Label>
                      {draft.stickerUrl && (
                        <button
                          type="button"
                          onClick={() => setDraft((d) => ({ ...d, stickerUrl: "" }))}
                          className="text-[11px] text-destructive hover:underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <input
                      ref={stickerFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleStickerFile}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full justify-start"
                      disabled={uploadingAsset !== null}
                      onClick={() => stickerFileRef.current?.click()}
                    >
                      <Upload className="mr-2 h-4 w-4 text-emerald-600" />
                      {uploadingAsset === "sticker"
                        ? "Uploading Sticker..."
                        : draft.stickerUrl
                          ? "Sticker Ready"
                          : "Upload PNG / Image"}
                    </Button>
                    <Input
                      placeholder="Or paste https://...sticker.png URL"
                      value={draft.stickerUrl}
                      onChange={(e) => setDraft((d) => ({ ...d, stickerUrl: e.target.value }))}
                      className="text-xs"
                    />
                  </div>
                </div>
              </div>

              <Button type="submit" disabled={saving || uploadingAsset !== null} className="w-full sm:w-auto">
                <Plus className="mr-2 h-4 w-4" />
                {saving ? "Saving..." : editingExistingId ? "Save Changes" : "Publish Festival Schedule"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="lg:col-span-5 space-y-4">
          <FestivalCanvasPreview item={draft} />

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-primary" />
                Optimization &amp; Battery Guarantees
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground space-y-1.5 leading-relaxed">
              <p>• Single cached Firestore read (<code className="text-foreground">app_settings/festivals</code>), refreshed at most once every 30 minutes.</p>
              <p>• Popup animation auto-stops after ~2.4s, plays once per day per festival, and is never shown over live QR scanners or maps.</p>
              <p>• Honors OS Reduce Motion accessibility preferences on both mobile and web.</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Scheduled List */}
      <Card>
        <CardHeader>
          <CardTitle>Scheduled Festivals ({sortedItems.length})</CardTitle>
          <CardDescription>Toggle any celebration on/off without deleting its configuration.</CardDescription>
        </CardHeader>
        <CardContent>
          {sortedItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No festivals scheduled yet. Pick a template above to launch your first celebration!
            </div>
          ) : (
            <div className="space-y-3">
              {sortedItems.map((item) => {
                const status = festivalStatus(item);
                const badge = STATUS_BADGE[status] ?? STATUS_BADGE.disabled;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-border p-4 bg-card"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {item.stickerUrl ? (
                        <img
                          src={item.stickerUrl}
                          alt={item.title}
                          className="h-10 w-10 rounded-lg object-contain shrink-0 border border-border/60"
                        />
                      ) : (
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                          style={{
                            backgroundColor: `${item.accentColor || item.colors[0] || "#6E5DEF"}20`,
                            color: item.accentColor || item.colors[0] || "#6E5DEF",
                          }}
                        >
                          <Sparkles className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-foreground">{item.title}</span>
                          <Badge variant="outline" className={badge.className}>
                            {badge.label}
                          </Badge>
                          <Badge variant="secondary" className="text-[11px] capitalize">
                            {item.audience}
                          </Badge>
                          <Badge variant="outline" className="text-[11px] capitalize">
                            {item.effectType}
                          </Badge>
                          {(item.lottieJson || item.lottieUrl) && (
                            <Badge variant="outline" className="text-[11px]">
                              <FileCode2 className="mr-1 h-3 w-3" />
                              Lottie
                            </Badge>
                          )}
                          {item.stickerUrl && (
                            <Badge variant="outline" className="text-[11px]">
                              <ImageIcon className="mr-1 h-3 w-3" />
                              Sticker
                            </Badge>
                          )}
                        </div>
                        {item.message && (
                          <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{item.message}</p>
                        )}
                        <p className="text-[11px] text-muted-foreground mt-1">
                          {item.startDate} to {item.endDate} • Placement: {item.placement}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Switch
                        checked={item.enabled}
                        disabled={saving}
                        onCheckedChange={(checked) => handleToggleItem(item.id, checked)}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setEditingExistingId(item.id);
                          setDraft({ ...item });
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        title="Edit festival"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive"
                        disabled={saving}
                        onClick={() => handleDeleteItem(item.id, item.title)}
                        title="Delete festival"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default Festivals;
