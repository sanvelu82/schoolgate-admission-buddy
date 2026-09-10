import { useEffect, useRef, useState, useCallback } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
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
import { ShieldCheck, UserCheck, X, Camera, RefreshCcw, ShieldAlert, Users, Clock, AlertTriangle } from "lucide-react";

type FullStudent = StudentFormData & { id: string };

const STUDENTS_COLLECTION = "students";

const RELATION_OPTIONS = ["Father", "Mother", "Guardian", "Uncle", "Aunt", "Grandparent", "Sibling", "Driver", "Other"];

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
      setParentVerified(false);
      setParentVerifiedId("");
      setShowPickerForm(false);
      return;
    }

    // 2. If it's not a student, check if it's a parent ID
    const currentStudents = scannedStudentsRef.current;
    if (currentStudents.length > 0) {
      beep();
      const parentId = decodedText.trim();
      
      let allMatch = true;
      const mismatched: FullStudent[] = [];

      // Check each student against the scanned parent ID using extended sibling/phone matching
      for (const s of currentStudents) {
        if (s.parentIdNumber === parentId) {
          continue;
        }
        
        let matchFound = false;
        try {
          // 1. Check if the scannedParentId is a valid parent doc and shares a phone number
          const parentDoc = await getDoc(doc(db, "parents", parentId));
          if (parentDoc.exists()) {
            const pData = parentDoc.data();
            const pPhone = String(pData.phone || pData.mobile || pData.id || "").trim();
            if (pPhone && (pPhone === s.fatherMobile || pPhone === s.motherMobile || pPhone === s.parentId)) {
              matchFound = true;
            }
          }
          
          if (!matchFound) {
            // 2. Check if there's a sibling student with this parentIdNumber that shares a phone number
            const q = query(collection(db, STUDENTS_COLLECTION), where("parentIdNumber", "==", parentId));
            const siblingSnap = await getDocs(q);
            for (const siblingDoc of siblingSnap.docs) {
              const sibling = siblingDoc.data();
              if (sibling.fatherMobile && (sibling.fatherMobile === s.fatherMobile || sibling.fatherMobile === s.motherMobile)) {
                matchFound = true;
                break;
              }
              if (sibling.motherMobile && (sibling.motherMobile === s.fatherMobile || sibling.motherMobile === s.motherMobile)) {
                matchFound = true;
                break;
              }
            }
          }
        } catch (e) {
          console.error("Error verifying parent match", e);
        }

        if (!matchFound) {
          allMatch = false;
          mismatched.push(s);
        }
      }
      
      if (allMatch) {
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

  const handleConfirmPickup = async () => {
    if (!pickerName.trim()) {
      toast.error("Please enter the name of person picking up");
      return;
    }
    if (!pickerRelation) {
      toast.error("Please select the relation");
      return;
    }

    const needsInform = pickerRelation !== "Father" && pickerRelation !== "Mother";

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

      speak("Pickup recorded successfully");
      toast.success("Pickup recorded successfully!");

      // Update today's picked IDs locally
      setTodayPickedIds(prev => {
        const next = new Set(prev);
        scannedStudents.forEach(s => next.add(s.id));
        return next;
      });

      // Reload history
      loadPickupHistory();

      // Reset form
      resetAll();
    } catch (err) {
      console.error("Failed to record pickup", err);
      toast.error("Failed to record pickup. Please try again.");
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
    setParentVerified(false);
    setParentVerifiedId("");
    setPickerName("");
    setPickerRelation("");
    setInformedToParent(false);
    setShowPickerForm(false);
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

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Emergency Pickup</h1>
          <p className="text-slate-500 mt-1">Scan student barcode(s) first, then scan the parent QR code to verify authorization.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={testVoice} variant="outline" className="gap-2 text-violet-600 border-violet-200 hover:bg-violet-50">
            🔊 Test Voice
          </Button>
          <Button onClick={resetAll} variant="outline" className="gap-2">
            <RefreshCcw className="h-4 w-4" /> Reset
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left Column: Scanner */}
        <Card className="border-0 shadow-lg ring-1 ring-slate-200 h-fit">
          <CardHeader className="bg-slate-50 border-b border-slate-100 pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <Camera className="h-5 w-5 text-indigo-500" />
              Unified Scanner
            </CardTitle>
            <CardDescription>Points camera at Student Barcode or Parent QR Code</CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            <div className="flex flex-col items-center justify-center">
              {scanStatus === "idle" || scanStatus === "error" ? (
                <div className="h-64 w-full border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center bg-slate-50">
                  <Camera className="h-12 w-12 text-slate-300 mb-4" />
                  <p className="text-slate-500 mb-4 text-center px-4">Camera is currently inactive</p>
                  <div className="flex gap-2">
                    <Button onClick={() => startScanner(facingMode)} className="bg-indigo-600 hover:bg-indigo-700">
                      Start Camera
                    </Button>
                    <Button onClick={() => setFacingMode(m => m === "environment" ? "user" : "environment")} variant="outline">
                      {facingMode === "environment" ? "Use Front Camera" : "Use Rear Camera"}
                    </Button>
                  </div>
                  {cameraError && <p className="text-sm text-red-500 mt-4 text-center px-4 max-w-sm">{cameraError}</p>}
                </div>
              ) : (
                <div className="w-full flex flex-col items-center gap-4">
                  <div className="relative w-full max-w-sm overflow-hidden rounded-xl border-4 border-slate-800 shadow-xl bg-black">
                    <div id="pickup-scanner-reader" className="w-full" style={{ minHeight: "250px" }}></div>
                  </div>
                  <div className="flex gap-2 w-full max-w-sm">
                    <Button onClick={stopScanner} variant="outline" className="flex-1">
                      Stop
                    </Button>
                    <Button onClick={toggleCamera} variant="outline" className="flex-1">
                      {facingMode === "environment" ? "Front Cam" : "Rear Cam"}
                    </Button>
                  </div>
                  <p className="text-sm text-slate-500 text-center animate-pulse">Scanning...</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Right Column: Status + Form */}
        <div className="space-y-6">
          {/* Verification Status */}
          <Card className={`border-0 shadow-lg ring-1 transition-colors ${parentVerified ? 'ring-emerald-500 bg-emerald-50' : 'ring-slate-200'}`}>
            <CardHeader className={`pb-4 border-b ${parentVerified ? 'border-emerald-200' : 'border-slate-100 bg-slate-50'}`}>
              <CardTitle className="text-lg flex items-center gap-2">
                <ShieldCheck className={`h-6 w-6 ${parentVerified ? 'text-emerald-600' : 'text-slate-400'}`} />
                Verification Status
              </CardTitle>
            </CardHeader>
            <CardContent className="p-6 flex flex-col items-center justify-center min-h-[120px]">
              {parentVerified ? (
                <div className="text-center">
                  <div className="mx-auto bg-emerald-100 w-16 h-16 rounded-full flex items-center justify-center mb-3 shadow-inner">
                    <ShieldCheck className="h-8 w-8 text-emerald-600" />
                  </div>
                  <h3 className="text-2xl font-bold text-emerald-700">VERIFIED</h3>
                  <p className="text-emerald-600 mt-1 font-medium">Parent ID matches {scannedStudents.length} student(s)</p>
                </div>
              ) : (
                <div className="text-center text-slate-500">
                  {scannedStudents.length === 0 ? (
                    <>
                      <UserCheck className="h-10 w-10 mx-auto text-slate-300 mb-3" />
                      <p>Waiting for students to be scanned...</p>
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-10 w-10 mx-auto text-orange-400 mb-3 animate-pulse" />
                      <p className="text-orange-600 font-medium text-lg">Scan Parent QR Code</p>
                      <p className="text-sm mt-1">to verify pickup for {scannedStudents.length} student(s)</p>
                    </>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Picked Up By Form - shown after parent verification */}
          {showPickerForm && parentVerified && (
            <Card className="border-0 shadow-lg ring-2 ring-indigo-300 bg-indigo-50/30">
              <CardHeader className="bg-indigo-50 border-b border-indigo-200 pb-4">
                <CardTitle className="text-lg flex items-center gap-2 text-indigo-800">
                  <UserCheck className="h-5 w-5 text-indigo-600" />
                  Picked Up By
                </CardTitle>
                <CardDescription className="text-indigo-600">Fill in who is picking up the student(s)</CardDescription>
              </CardHeader>
              <CardContent className="p-6 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="picker-name" className="font-medium">Name *</Label>
                  <Input
                    id="picker-name"
                    placeholder="Enter name of person picking up"
                    value={pickerName}
                    onChange={e => setPickerName(e.target.value)}
                    className="bg-white"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="font-medium">Relation to Student *</Label>
                  <Select value={pickerRelation} onValueChange={setPickerRelation}>
                    <SelectTrigger className="bg-white">
                      <SelectValue placeholder="Select relation" />
                    </SelectTrigger>
                    <SelectContent>
                      {RELATION_OPTIONS.map(r => (
                        <SelectItem key={r} value={r}>{r}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {isNotParent && (
                  <div className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                    <Checkbox
                      id="informed-parent"
                      checked={informedToParent}
                      onCheckedChange={(checked) => setInformedToParent(checked === true)}
                    />
                    <Label htmlFor="informed-parent" className="text-sm text-amber-800 cursor-pointer">
                      Parent (Father/Mother) has been informed about this pickup
                    </Label>
                  </div>
                )}

                <Button
                  onClick={handleConfirmPickup}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-lg py-6"
                  disabled={!pickerName.trim() || !pickerRelation}
                >
                  <ShieldCheck className="h-5 w-5 mr-2" />
                  Confirm Pickup
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Scanned Students List */}
          <Card className="border-0 shadow-lg ring-1 ring-slate-200">
            <CardHeader className="bg-slate-50 border-b border-slate-100 pb-4 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Users className="h-5 w-5 text-blue-500" />
                  Scanned Students
                </CardTitle>
                <CardDescription>Students ready for pickup</CardDescription>
              </div>
              <div className="bg-blue-100 text-blue-700 font-bold px-3 py-1 rounded-full text-sm">
                {scannedStudents.length}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {scannedStudents.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  No students scanned yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[300px] overflow-y-auto">
                  {scannedStudents.map(student => (
                    <div key={student.id} className="p-4 flex items-center justify-between hover:bg-slate-50 group transition-colors">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold overflow-hidden border border-blue-200">
                          {student.studentPhoto ? (
                            <img src={student.studentPhoto} alt={student.studentFullName} className="h-full w-full object-cover" />
                          ) : (
                            student.studentFullName.charAt(0)
                          )}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900">{student.studentFullName}</p>
                          <p className="text-xs text-slate-500">Reg: {student.registrationNumber || student.admissionNumber} • Class: {student.classApplyingFor} {student.section}</p>
                        </div>
                      </div>
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="text-slate-400 hover:text-red-600 hover:bg-red-50 opacity-0 group-hover:opacity-100"
                        onClick={() => {
                          setScannedStudents(prev => prev.filter(s => s.id !== student.id));
                          setParentVerified(false);
                          setParentVerifiedId("");
                          setShowPickerForm(false);
                        }}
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
      </div>

      {/* Recent Pickups History */}
      <Card className="border-0 shadow-lg ring-1 ring-slate-200">
        <CardHeader className="bg-slate-50 border-b border-slate-100 pb-4 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-lg flex items-center gap-2">
              <Clock className="h-5 w-5 text-violet-500" />
              Recent Pickups (Last 3 Days)
            </CardTitle>
            <CardDescription>History of verified emergency pickups</CardDescription>
          </div>
          <Button variant="ghost" size="sm" onClick={loadPickupHistory} className="text-violet-600">
            <RefreshCcw className="h-4 w-4 mr-1" /> Refresh
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {loadingHistory ? (
            <div className="p-8 text-center text-slate-500">Loading pickup history...</div>
          ) : recentPickups.length === 0 ? (
            <div className="p-8 text-center text-slate-500">No pickups recorded in the last 3 days.</div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[400px] overflow-y-auto">
              {recentPickups.map(pickup => (
                <div key={pickup.id} className={`p-4 ${isToday(pickup.createdAt) ? 'bg-green-50/50' : ''}`}>
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        {isToday(pickup.createdAt) && (
                          <span className="text-[10px] font-bold bg-green-100 text-green-700 px-2 py-0.5 rounded-full uppercase">Today</span>
                        )}
                        <span className="text-xs text-slate-500">{formatTime(pickup.createdAt)}</span>
                      </div>
                      <div className="flex flex-wrap gap-2 mt-1">
                        {pickup.students.map((s, i) => (
                          <span key={i} className="inline-flex items-center gap-1 bg-blue-100 text-blue-800 text-xs font-medium px-2 py-1 rounded-full">
                            {s.name}
                            <span className="text-blue-500 text-[10px]">({s.registrationNumber})</span>
                          </span>
                        ))}
                      </div>
                      <div className="mt-2 text-sm text-slate-600">
                        <span className="font-medium">Picked up by:</span>{" "}
                        {pickup.pickedUpBy?.name || "N/A"}{" "}
                        <span className="text-slate-400">({pickup.pickedUpBy?.relation || "N/A"})</span>
                        {pickup.pickedUpBy?.relation && pickup.pickedUpBy.relation !== "Father" && pickup.pickedUpBy.relation !== "Mother" && (
                          <span className={`ml-2 text-xs font-medium ${pickup.pickedUpBy.informedToParent ? 'text-green-600' : 'text-red-600'}`}>
                            {pickup.pickedUpBy.informedToParent ? "✓ Parent informed" : "⚠ Parent NOT informed"}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
