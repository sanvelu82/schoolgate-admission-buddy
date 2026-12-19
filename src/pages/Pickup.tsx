import { useEffect, useRef, useState, useCallback } from "react";
import { collection, query, where, getDocs, limit } from "firebase/firestore";
import { recordPickup, getRecentPickups, getTodayPickedStudentIds, type PickupRecord } from "@/lib/firestoreService";
import { db } from "@/lib/firebase";
import { StudentFormData } from "@/lib/admissionTypes";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { CheckParent, ParentFaces, PasscodeAccepted, PickupSteps } from "@/components/pickup/PickupVerify";
import {
  PICKUP_RELATIONS, checkPickupCode, confirmPickupWithCode, isPickupCode, parentCardMatches, pickupRefusalMessage,
  type PickupCodeAccepted, type PickupCodeRefused,
} from "@/lib/pickupCodeService";
import { ShieldCheck, UserCheck, X, Camera, RefreshCcw, Users, Clock, KeyRound, IdCard } from "lucide-react";

type FullStudent = StudentFormData & { id: string };

const STUDENTS_COLLECTION = "students";

/** A message for a failed call to the server (not for a wrong passcode). */
function serverError(err: unknown): string {
  if (!navigator.onLine) return "No internet, so the passcode can't be checked. Connect and try again.";
  const e = err as { code?: string; message?: string };
  const known = ["functions/permission-denied", "functions/failed-precondition", "functions/invalid-argument"];
  return known.includes(e?.code ?? "") && e.message ? e.message : "The passcode could not be checked. Please try again.";
}

export default function Pickup() {
  const [scannedStudents, setScannedStudents] = useState<FullStudent[]>([]);
  const scannedStudentsRef = useRef<FullStudent[]>([]);
  useEffect(() => {
    scannedStudentsRef.current = scannedStudents;
  }, [scannedStudents]);

  const [parentVerified, setParentVerified] = useState<boolean>(false);
  const [parentVerifiedId, setParentVerifiedId] = useState<string>("");

  // Picked up by fields
  const [pickerName, setPickerName] = useState("");
  const [pickerRelation, setPickerRelation] = useState("");
  const [informedToParent, setInformedToParent] = useState(false);
  const [showPickerForm, setShowPickerForm] = useState(false);

  // One-time passcode from the parent's app. Only the server can accept it.
  const [code, setCode] = useState("");
  const [checkingCode, setCheckingCode] = useState(false);
  const [codeRefused, setCodeRefused] = useState<PickupCodeRefused | null>(null);
  const [codeError, setCodeError] = useState("");
  const [codeAccepted, setCodeAccepted] = useState<PickupCodeAccepted | null>(null);
  const [saving, setSaving] = useState(false);
  const codeRequest = useRef(0); // answers for an older list of students are ignored
  const acceptedCode = useRef(""); // checked again by itself when one more child is scanned

  // Recent pickups & already picked today
  const [recentPickups, setRecentPickups] = useState<PickupRecord[]>([]);
  const [todayPickedIds, setTodayPickedIds] = useState<Set<string>>(new Set());
  const [loadingHistory, setLoadingHistory] = useState(true);

  const [scanStatus, setScanStatus] = useState<"idle" | "scanning" | "error">("idle");
  const [cameraError, setCameraError] = useState<string>("");
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<{ code: string; timestamp: number } | null>(null);
  const voicesLoadedRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const scanCooldownMs = 1500;

  // Pre-load voices on mount
  useEffect(() => {
    if ("speechSynthesis" in window) {
      // Force load voices
      window.speechSynthesis.getVoices();
      const onVoicesChanged = () => {
        voicesLoadedRef.current = true;
      };
      window.speechSynthesis.addEventListener("voiceschanged", onVoicesChanged);
      return () => {
        window.speechSynthesis.removeEventListener("voiceschanged", onVoicesChanged);
      };
    }
  }, []);

  // Load recent pickups and today's picked student IDs on mount
  const loadPickupHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const [pickups, pickedIds] = await Promise.all([
        getRecentPickups(),
        getTodayPickedStudentIds(),
      ]);
      setRecentPickups(pickups);
      setTodayPickedIds(pickedIds);
    } catch (err) {
      console.error("Failed to load pickup history", err);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadPickupHistory();
  }, [loadPickupHistory]);

  // Get or create AudioContext (reuse to avoid browser limits)
  const getAudioCtx = () => {
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  };

  // Robust speak function
  const speak = useCallback((text: string) => {
    if (!("speechSynthesis" in window)) return;
    
    // Cancel anything currently playing
    window.speechSynthesis.cancel();
    
    const doSpeak = () => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 0.85;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;
      
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 0) {
        // Prefer a female English voice for clarity
        const preferred = voices.find(v => v.lang === "en-US" && v.name.includes("Female")) 
          || voices.find(v => v.lang === "en-US")
          || voices.find(v => v.lang.startsWith("en"))
          || voices[0];
        if (preferred) utterance.voice = preferred;
      }
      
      window.speechSynthesis.speak(utterance);
      
      // Chrome bug workaround: speech can get stuck, resume it
      const resumeTimer = setInterval(() => {
        if (!window.speechSynthesis.speaking) {
          clearInterval(resumeTimer);
        } else {
          window.speechSynthesis.resume();
        }
      }, 200);
      
      utterance.onend = () => clearInterval(resumeTimer);
      utterance.onerror = () => clearInterval(resumeTimer);
    };
    
    // Small delay to let cancel() take effect
    setTimeout(doSpeak, 150);
  }, []);

  const beep = useCallback(() => {
    try {
      const ctx = getAudioCtx();
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(800, ctx.currentTime);
      gainNode.gain.setValueAtTime(0.15, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.15);
    } catch (e) {
      // ignore
    }
  }, []);

  // Play a loud success chime (3 ascending tones)
  const successChime = useCallback(() => {
    try {
      const ctx = getAudioCtx();
      const notes = [523, 659, 784]; // C5, E5, G5
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.15);
        gain.gain.setValueAtTime(0.2, ctx.currentTime + i * 0.15);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.15 + 0.3);
        osc.start(ctx.currentTime + i * 0.15);
        osc.stop(ctx.currentTime + i * 0.15 + 0.3);
      });
    } catch (e) {
      // ignore
    }
  }, []);

  // Test voice button handler (direct user gesture)
  const toggleCamera = async () => {
    const newMode = facingMode === "environment" ? "user" : "environment";
    setFacingMode(newMode);
    if (scanStatus === "scanning") {
      await stopScanner();
      setTimeout(() => startScanner(newMode), 300);
    }
  };

  const testVoice = () => {
    // Resume audio context on user gesture
    getAudioCtx();
    beep();
    speak("Voice alert is working");
  };

  const findStudentByExactField = async (field: "admissionNumber" | "registrationNumber", code: string) => {
    const q = query(collection(db, STUDENTS_COLLECTION), where(field, "==", code));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return null;
    const row = snapshot.docs[0];
    return { id: row.id, ...(row.data() as StudentFormData) };
  };

  const findStudentByBarcode = async (rawCode: string): Promise<FullStudent | null> => {
    const code = rawCode.trim();
    if (!code) return null;

    let candidate = code;
    try {
      const parsed = JSON.parse(code) as Record<string, unknown>;
      if (typeof parsed.registrationNumber === "string") candidate = parsed.registrationNumber;
      else if (typeof parsed.admissionNumber === "string") candidate = parsed.admissionNumber;
      else if (typeof parsed.code === "string") candidate = parsed.code;
    } catch {
      // Keep candidate as plain text
    }

    const [byRegistration, byAdmission] = await Promise.all([
      findStudentByExactField("registrationNumber", candidate),
      findStudentByExactField("admissionNumber", candidate),
    ]);
    return byRegistration || byAdmission || null;
  };

  /** Any change to the students means the parent must be checked again. */
  const clearVerification = () => {
    codeRequest.current++;
    acceptedCode.current = "";
    setParentVerified(false);
    setParentVerifiedId("");
    setShowPickerForm(false);
    setCode("");
    setCheckingCode(false);
    setCodeRefused(null);
    setCodeError("");
    setCodeAccepted(null);
  };

  const removeStudents = (ids: string[]) => {
    setScannedStudents(prev => prev.filter(s => !ids.includes(s.id)));
    clearVerification();
  };

  const handleCode = async (value: string, studentIds = scannedStudentsRef.current.map(s => s.id)) => {
    setCode(value);
    setCodeRefused(null);
    setCodeError("");
    if (!isPickupCode(value)) return;
    const request = ++codeRequest.current;
    setCheckingCode(true);
    try {
      const answer = await checkPickupCode(value, studentIds);
      if (request !== codeRequest.current) return;
      if (answer.ok === true) {
        setCodeAccepted(answer);
        acceptedCode.current = value;
        successChime();
        speak("Passcode accepted. Please check the visitor's name.");
      } else if (answer.ok === false) {
        setCodeRefused(answer);
        setCode("");
        speak("Passcode not accepted");
      }
    } catch (err) {
      if (request !== codeRequest.current) return;
      console.error("Passcode check failed", err);
      setCodeError(serverError(err));
      setCode("");
    } finally {
      if (request === codeRequest.current) setCheckingCode(false);
    }
  };

  const handleConfirmCode = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const answer = await confirmPickupWithCode(code, scannedStudents.map(s => s.id));
      if (answer.ok === false) {
        clearVerification();
        setCodeRefused(answer);
        speak("Pickup not recorded");
        toast.error(pickupRefusalMessage(answer));
        return;
      }
      pickupSaved();
    } catch (err) {
      console.error("Failed to record pickup", err);
      toast.error("The pickup was not recorded. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const processScannedCode = async (decodedText: string) => {
    const now = Date.now();
    if (
      lastScannedRef.current &&
      lastScannedRef.current.code === decodedText &&
      now - lastScannedRef.current.timestamp < scanCooldownMs
    ) {
      return;
    }
    lastScannedRef.current = { code: decodedText, timestamp: now };

    // 1. Try to find if it's a student
    const student = await findStudentByBarcode(decodedText);
    
    if (student) {
      beep();

      // Check if already picked up today
      if (todayPickedIds.has(student.id)) {
        speak("Already picked up");
        toast.warning(`${student.studentFullName} has already been picked up today!`, {
          style: { background: "#f59e0b", color: "#fff" },
        });
        return;
      }

      setScannedStudents(prev => {
        if (prev.some(s => s.id === student.id)) {
          toast.info(`${student.studentFullName} already in list`);
          return prev;
        }
        toast.success(`Student ${student.studentFullName} added`);
        return [...prev, student];
      });
      const code = acceptedCode.current;
      const ids = [...new Set([...scannedStudentsRef.current.map(s => s.id), student.id])];
      clearVerification();
      if (code) handleCode(code, ids);
      return;
    }

    // 2. If it's not a student, check if it's a parent ID
    const currentStudents = scannedStudentsRef.current;
    if (currentStudents.length > 0) {
      beep();
      const parentId = decodedText.trim();
      
      // The QR on the card (printed or in the parent's app) is the parent number.
      let mismatched = currentStudents.filter(s => !parentCardMatches(s, parentId, []));
      if (mismatched.length > 0 && parentId) {
        // A brother or sister may be recorded under another parent number.
        try {
          const siblings = await getDocs(query(collection(db, STUDENTS_COLLECTION), where("parentIdNumber", "==", parentId), limit(10)));
          const family = siblings.docs.map(d => d.data() as StudentFormData);
          mismatched = mismatched.filter(s => !parentCardMatches(s, parentId, family));
        } catch (e) {
          console.error("Error verifying parent match", e);
        }
      }
      // A student card scanned meanwhile changes who must be checked.
      if (scannedStudentsRef.current !== currentStudents) return;
      const allMatch = mismatched.length === 0;

      if (allMatch) {
        clearVerification();
        setParentVerified(true);
        setParentVerifiedId(parentId);
        setShowPickerForm(true);
        successChime();
        speak("Successfully verified. Please fill pickup details.");
        toast.success("Parent Verified! Fill pickup details to complete.", { style: { background: "#10b981", color: "#fff" } });
      } else {
        speak("Verification failed");
        toast.error(`Parent ID does not match for: ${mismatched.map(s => s.studentFullName).join(", ")}`);
      }
    } else {
      toast.error("Please scan at least one student barcode first!");
    }
  };

  const pickupSaved = () => {
    speak("Pickup recorded successfully");
    toast.success("Pickup recorded successfully!");
    const ids = scannedStudents.map(s => s.id);
    setTodayPickedIds(prev => new Set([...prev, ...ids]));
    loadPickupHistory();
    resetAll();
  };

  const handleConfirmPickup = async () => {
    if (saving) return;
    if (!pickerName.trim()) {
      toast.error("Please enter the name of person picking up");
      return;
    }
    if (!pickerRelation) {
      toast.error("Please select the relation");
      return;
    }

    const needsInform = pickerRelation !== "Father" && pickerRelation !== "Mother";

    setSaving(true);
    try {
      await recordPickup(
        parentVerifiedId,
        scannedStudents.map(s => ({
          id: s.id,
          name: s.studentFullName,
          registrationNumber: s.registrationNumber || s.admissionNumber,
        })),
        {
          name: pickerName.trim(),
          relation: pickerRelation,
          informedToParent: needsInform ? informedToParent : true,
        }
      );

      pickupSaved();
    } catch (err) {
      console.error("Failed to record pickup", err);
      toast.error("Failed to record pickup. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const startScanner = async (mode = facingMode) => {
    // Unlock audio context on this user gesture so future speak()/beep() calls work
    getAudioCtx();
    // Also prime speechSynthesis with a silent utterance
    if ("speechSynthesis" in window) {
      const silent = new SpeechSynthesisUtterance("");
      silent.volume = 0;
      window.speechSynthesis.speak(silent);
    }
    setCameraError("");
    setScanStatus("scanning");

    setTimeout(async () => {
      try {
        if (!document.getElementById("pickup-scanner-reader")) {
          setCameraError("Scanner container is not ready yet. Please retry.");
          setScanStatus("error");
          return;
        }

        const html5QrCode = new Html5Qrcode("pickup-scanner-reader");
        html5QrCodeRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: mode },
          {
            fps: 15,
            formatsToSupport: [
              Html5QrcodeSupportedFormats.QR_CODE,
              Html5QrcodeSupportedFormats.CODE_128,
              Html5QrcodeSupportedFormats.CODE_39,
              Html5QrcodeSupportedFormats.CODE_93,
            ],
            experimentalFeatures: {
              useBarCodeDetectorIfSupported: true
            }
          },
          (decodedText) => {
            processScannedCode(decodedText);
          },
          () => {}
        );
      } catch (err: any) {
        console.error("Scanner error:", err);
        setCameraError(err?.message || "Failed to start camera. Please check permissions.");
        setScanStatus("error");
        if (html5QrCodeRef.current) {
          html5QrCodeRef.current.clear();
          html5QrCodeRef.current = null;
        }
      }
    }, 150);
  };

  const stopScanner = useCallback(async () => {
    if (html5QrCodeRef.current) {
      try {
        if (html5QrCodeRef.current.isScanning || html5QrCodeRef.current.getState?.() === 2) {
          await html5QrCodeRef.current.stop();
        }
        try { html5QrCodeRef.current.clear(); } catch (e) {}
      } catch (err) {
        console.error("Failed to stop scanner", err);
      }
      html5QrCodeRef.current = null;
    }
    setScanStatus("idle");
  }, []);

  useEffect(() => {
    return () => {
      if (html5QrCodeRef.current) {
        try {
          if (html5QrCodeRef.current.isScanning || html5QrCodeRef.current.getState?.() === 2) {
            html5QrCodeRef.current.stop().then(() => {
              try { html5QrCodeRef.current?.clear(); } catch (e) {}
            }).catch(console.error);
          } else {
            try { html5QrCodeRef.current.clear(); } catch (e) {}
          }
        } catch (err) {
          console.error("Cleanup error", err);
        }
      }
    };
  }, []);

  const resetAll = () => {
    setScannedStudents([]);
    clearVerification();
    setPickerName("");
    setPickerRelation("");
    setInformedToParent(false);
    lastScannedRef.current = null;
  };

  const isNotParent = pickerRelation && pickerRelation !== "Father" && pickerRelation !== "Mother";

  const formatTime = (date: Date) => {
    return date.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });
  };

  const isToday = (date: Date) => {
    const now = new Date();
    return date.getDate() === now.getDate() && date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  };

  const step = scannedStudents.length === 0 ? 1 : parentVerified || codeAccepted ? 3 : 2;
  const firstWithParents = scannedStudents.find(s => s.fatherPhoto || s.motherPhoto) ?? scannedStudents[0];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Emergency Pickup</h1>
          <p className="mt-1 text-muted-foreground">Scan the student cards, then check the parent.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={testVoice} variant="outline">🔊 Test voice</Button>
          <Button onClick={resetAll} variant="outline" className="gap-2">
            <RefreshCcw className="h-4 w-4" /> Start again
          </Button>
        </div>
      </div>

      <PickupSteps current={step} />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="space-y-5">
          <Card className="rounded-2xl">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Camera className="h-5 w-5 text-primary" /> Scanner
              </CardTitle>
              <CardDescription>Student cards first, then the parent ID card.</CardDescription>
            </CardHeader>
            <CardContent>
              {scanStatus === "idle" || scanStatus === "error" ? (
                <div className="flex h-56 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/40">
                  <Camera className="mb-3 h-11 w-11 text-muted-foreground/50" />
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button onClick={() => startScanner(facingMode)}>Start camera</Button>
                    <Button onClick={() => setFacingMode(m => (m === "environment" ? "user" : "environment"))} variant="outline">
                      {facingMode === "environment" ? "Use front camera" : "Use rear camera"}
                    </Button>
                  </div>
                  {cameraError && <p className="mt-4 max-w-sm px-4 text-center text-sm text-destructive">{cameraError}</p>}
                </div>
              ) : (
                <div className="flex w-full flex-col items-center gap-4">
                  <div className="relative w-full max-w-sm overflow-hidden rounded-2xl border-4 border-foreground/80 bg-black">
                    <div id="pickup-scanner-reader" className="w-full" style={{ minHeight: "250px" }}></div>
                  </div>
                  <div className="flex w-full max-w-sm gap-2">
                    <Button onClick={stopScanner} variant="outline" className="flex-1">Stop</Button>
                    <Button onClick={toggleCamera} variant="outline" className="flex-1">
                      {facingMode === "environment" ? "Front camera" : "Rear camera"}
                    </Button>
                  </div>
                  <p className="animate-pulse text-center text-sm text-muted-foreground">Scanning...</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-2xl">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Users className="h-5 w-5 text-primary" /> Scanned students
              </CardTitle>
              <span className="rounded-full bg-primary/15 px-3 py-1 text-sm font-bold text-primary">{scannedStudents.length}</span>
            </CardHeader>
            <CardContent className="pt-0">
              {scannedStudents.length === 0 ? (
                <p className="py-6 text-center text-muted-foreground">No students scanned yet.</p>
              ) : (
                <div className="max-h-[300px] divide-y divide-border overflow-y-auto">
                  {scannedStudents.map(student => (
                    <div key={student.id} className="flex items-center gap-3 py-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15 font-bold text-primary">
                        {student.studentPhoto ? (
                          <img src={student.studentPhoto} alt="" className="h-full w-full object-cover" />
                        ) : (
                          (student.studentFullName || "?").charAt(0)
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold">{student.studentFullName}</p>
                        <p className="text-xs text-muted-foreground">
                          {student.registrationNumber || student.admissionNumber} · Class {student.classApplyingFor} {student.section}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={saving}
                        aria-label={`Remove ${student.studentFullName}`}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => removeStudents([student.id])}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          {step === 1 && (
            <Card className="rounded-2xl">
              <CardContent className="flex min-h-[220px] flex-col items-center justify-center p-6 text-center text-muted-foreground">
                <UserCheck className="mb-3 h-10 w-10 opacity-50" />
                <p>Scan the ID card of every child who is leaving.</p>
              </CardContent>
            </Card>
          )}

          {step === 2 && (
            <CheckParent code={code} onCode={value => handleCode(value)} checking={checkingCode} refused={codeRefused} error={codeError} onRemove={removeStudents} />
          )}

          {codeAccepted && (
            <PasscodeAccepted
              answer={codeAccepted}
              childNames={scannedStudents.map(s => s.studentFullName)}
              saving={saving}
              onConfirm={handleConfirmCode}
              onStop={() => {
                clearVerification();
                toast.info("Pickup stopped. The passcode was not used. Call the parent.");
              }}
            />
          )}

          {showPickerForm && parentVerified && (
            <Card className="rounded-2xl border-emerald-500/60">
              <CardHeader className="rounded-t-2xl bg-emerald-500/10 pb-4">
                <CardTitle className="flex items-center gap-2 text-lg text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="h-6 w-6" /> Parent ID matches
                </CardTitle>
                <CardDescription>Check the face with the school's photo.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-5">
                <ParentFaces
                  parents={[
                    { name: firstWithParents?.fatherName ?? "", relation: "Father", photo: firstWithParents?.fatherPhoto },
                    { name: firstWithParents?.motherName ?? "", relation: "Mother", photo: firstWithParents?.motherPhoto },
                  ]}
                />
                <div className="space-y-2">
                  <Label htmlFor="picker-name">Who is collecting? *</Label>
                  <Input id="picker-name" placeholder="Name" value={pickerName} onChange={e => setPickerName(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Relation to student *</Label>
                  <Select value={pickerRelation} onValueChange={setPickerRelation}>
                    <SelectTrigger aria-label="Relation to student">
                      <SelectValue placeholder="Select relation" />
                    </SelectTrigger>
                    <SelectContent>
                      {PICKUP_RELATIONS.map(r => (
                        <SelectItem key={r} value={r}>{r}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {isNotParent && (
                  <div className="flex items-center gap-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3">
                    <Checkbox id="informed-parent" checked={informedToParent} onCheckedChange={checked => setInformedToParent(checked === true)} />
                    <Label htmlFor="informed-parent" className="cursor-pointer text-sm">
                      Parent (Father/Mother) has been informed about this pickup
                    </Label>
                  </div>
                )}
                <Button
                  onClick={handleConfirmPickup}
                  className="h-12 w-full gap-2 bg-emerald-600 text-base font-semibold text-white hover:bg-emerald-700"
                  disabled={saving || !pickerName.trim() || !pickerRelation}
                >
                  <ShieldCheck className="h-5 w-5" /> Confirm pickup
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Card className="rounded-2xl">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Clock className="h-5 w-5 text-primary" /> Recent pickups (last 3 days)
          </CardTitle>
          <Button variant="ghost" size="sm" onClick={loadPickupHistory} className="text-primary">
            <RefreshCcw className="mr-1 h-4 w-4" /> Refresh
          </Button>
        </CardHeader>
        <CardContent className="pt-0">
          {loadingHistory ? (
            <p className="py-6 text-center text-muted-foreground">Loading pickup history...</p>
          ) : recentPickups.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">No pickups recorded in the last 3 days.</p>
          ) : (
            <div className="max-h-[400px] divide-y divide-border overflow-y-auto">
              {recentPickups.map(pickup => (
                <div key={pickup.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <div className="w-44 text-sm text-muted-foreground">
                    {isToday(pickup.createdAt) && (
                      <span className="mr-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Today</span>
                    )}
                    {formatTime(pickup.createdAt)}
                  </div>
                  <div className="min-w-[200px] flex-1 text-sm">
                    <p className="font-semibold">{pickup.students.map(s => `${s.name} (${s.registrationNumber})`).join(", ")}</p>
                    <p className="text-muted-foreground">
                      with {pickup.pickedUpBy?.name || "N/A"} ({pickup.pickedUpBy?.relation || "N/A"})
                      {pickup.pickedUpBy?.relation && pickup.pickedUpBy.relation !== "Father" && pickup.pickedUpBy.relation !== "Mother" && (
                        <span className={`ml-2 text-xs font-medium ${pickup.pickedUpBy.informedToParent ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>
                          {pickup.pickedUpBy.informedToParent ? "✓ Parent informed" : "⚠ Parent NOT informed"}
                        </span>
                      )}
                    </p>
                  </div>
                  {pickup.verifiedBy === "passcode" ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">
                      <KeyRound className="h-3.5 w-3.5" /> Passcode
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold">
                      <IdCard className="h-3.5 w-3.5" /> Parent card
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
