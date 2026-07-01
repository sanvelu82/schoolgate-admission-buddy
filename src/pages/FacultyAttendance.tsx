import { useEffect, useRef, useState, useCallback } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats, type CameraDevice } from "html5-qrcode";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CheckCircle2, Camera, X, RefreshCcw, Users, Clock } from "lucide-react";
import { subscribeStaff, type StaffMember, logStaffAttendance, getTodayStaffAttendance, type StaffAttendanceRecord, deleteOldAttendanceRecords } from "@/lib/facultyService";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function FacultyAttendance() {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [recentLogs, setRecentLogs] = useState<StaffAttendanceRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const [scanStatus, setScanStatus] = useState<"idle" | "scanning" | "error">("idle");
  const [cameraError, setCameraError] = useState<string>("");
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<{ code: string; timestamp: number } | null>(null);
  const voicesLoadedRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recentLogsRef = useRef<StaffAttendanceRecord[]>([]);
  const scanCooldownMs = 3000;

  // Fix stale closure for the scanner callback
  const processScannedCodeRef = useRef<(code: string) => void>(() => {});

  useEffect(() => {
    // Silently delete records older than 60 days to save storage
    deleteOldAttendanceRecords();
    
    const unsub = subscribeStaff((data) => {
      setStaff(data);
    });
    return () => unsub();
  }, []);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const logs = await getTodayStaffAttendance();
      setRecentLogs(logs);
      recentLogsRef.current = logs;
    } catch (err) {
      console.error("Failed to load attendance history", err);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if ("speechSynthesis" in window) {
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

  const getAudioCtx = () => {
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  };

  const speak = useCallback((text: string) => {
    if (!("speechSynthesis" in window)) return;
    console.log("TTS: will speak:", text);

    // Absolute simplest possible approach:
    // 1. No cancel() — it breaks Chrome
    // 2. No voice selection — let the browser pick its default
    // 3. No setTimeout wrapper — call speak() directly
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.volume = 1.0;
    utterance.rate = 0.9;
    
    // Attempt to find a high-quality female voice
    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      const bestFemaleVoice = 
        voices.find(v => v.name === "Samantha") || // macOS premium female
        voices.find(v => v.name === "Google US English Female") || // Android/ChromeOS premium female
        voices.find(v => v.name === "Microsoft Zira - English (United States)") || // Windows female
        voices.find(v => v.name === "Karen") || // macOS Australian female
        voices.find(v => v.name === "Moira") || // macOS Irish female
        voices.find(v => v.name.includes("Female") && v.lang.startsWith("en")) || 
        voices.find(v => v.name.includes("female") && v.lang.startsWith("en")) ||
        voices[0]; // fallback to whatever is default

      if (bestFemaleVoice) {
        utterance.voice = bestFemaleVoice;
        console.log("Selected premium voice:", bestFemaleVoice.name);
      }
    }

    // Keep reference alive to prevent GC
    (window as any)._ttsUtterance = utterance;

    utterance.onstart = () => console.log("TTS: speech started playing");
    utterance.onend = () => console.log("TTS: speech finished");
    utterance.onerror = (ev) => console.error("TTS: speech error:", ev.error);

    window.speechSynthesis.speak(utterance);
    console.log("TTS: speak() called. speaking:", window.speechSynthesis.speaking, "pending:", window.speechSynthesis.pending);
  }, []);

  const beep = useCallback((type: "check-in" | "check-out") => {
    try {
      const ctx = getAudioCtx();
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);
      oscillator.type = "sine";
      
      if (type === "check-in") {
        // Two ascending notes (C5 to E5)
        oscillator.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        oscillator.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1); // E5
      } else {
        // Two descending notes (E5 to C5)
        oscillator.frequency.setValueAtTime(659.25, ctx.currentTime); // E5
        oscillator.frequency.setValueAtTime(523.25, ctx.currentTime + 0.1); // C5
      }

      gainNode.gain.setValueAtTime(0.15, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
      
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.3);
    } catch (err) {
      console.warn("Audio beep failed", err);
    }
  }, []);

  const processScannedCode = async (code: string) => {
    const trimmedCode = code.trim();
    if (!trimmedCode) return;

    const now = Date.now();
    if (lastScannedRef.current && lastScannedRef.current.code === trimmedCode && now - lastScannedRef.current.timestamp < scanCooldownMs) {
      return; 
    }
    lastScannedRef.current = { code: trimmedCode, timestamp: now };

    const member = staff.find(s => 
      s.staffId?.toLowerCase() === trimmedCode.toLowerCase() || 
      s.phone === trimmedCode
    );

    if (!member) {
      toast.error(`No staff found with ID/Phone: ${trimmedCode}`);
      return;
    }

    // Determine check-in vs check-out based on the last scan for this staff member
    const staffLogsToday = recentLogsRef.current.filter(log => log.staffId === member.staffId || log.staffId === member.id);
    
    let type: "check-in" | "check-out" = "check-in";
    if (staffLogsToday.length > 0) {
      const lastLog = staffLogsToday[0];
      if (lastLog.type === "check-in") {
        let lastTimeMs = Date.now();
        if (lastLog.timestamp) {
          lastTimeMs = typeof lastLog.timestamp.toMillis === 'function' 
            ? lastLog.timestamp.toMillis() 
            : new Date(lastLog.timestamp).getTime();
        }
        
        const thirtyMinsMs = 30 * 60 * 1000;
        if (Date.now() - lastTimeMs < thirtyMinsMs) {
          // Less than 30 minutes since last check-in -> treat as check-in
          type = "check-in";
        } else {
          // 30+ minutes passed -> treat as check-out
          type = "check-out";
        }
      } else {
        // Last was check-out -> next is check-in
        type = "check-in";
      }
    }
    
    // Optimistically push to ref immediately so rapid subsequent scans see the updated length
    recentLogsRef.current = [
      { staffId: member.staffId || member.id!, name: member.name, role: member.role, type, timestamp: null } as any,
      ...recentLogsRef.current
    ];
    
    const firstName = member.name.split(" ")[0];
    
    // Play distinctive beep first
    beep(type);
    
    // Speak AFTER beep finishes (300ms delay)
    setTimeout(() => {
      if (type === "check-in") {
        speak(`Welcome, ${firstName}.`);
      } else {
        speak(`Goodbye, ${firstName}.`);
      }
    }, 400);

    // Log to Firebase (async, doesn't block voice)
    try {
      await logStaffAttendance(member, type);
      toast.success(`${member.name} ${type} successful`);
      loadHistory();
    } catch (err) {
      console.error("Attendance log failed", err);
      toast.error("Failed to log attendance");
    }
  };

  useEffect(() => {
    processScannedCodeRef.current = processScannedCode;
  }, [processScannedCode]);

  const startScanner = async () => {
    try {
      setScanStatus("scanning");
      setCameraError("");
      
      // Need audio context user interaction
      getAudioCtx();
      if ("speechSynthesis" in window) {
        const silent = new SpeechSynthesisUtterance("");
        silent.volume = 0;
        window.speechSynthesis.speak(silent);
      }

      setTimeout(async () => {
        if (!document.getElementById("attendance-scanner-reader")) {
          setCameraError("Scanner container is not ready yet. Please retry.");
          setScanStatus("error");
          return;
        }

        const html5QrCode = new Html5Qrcode("attendance-scanner-reader");
        html5QrCodeRef.current = html5QrCode;

        const devices = await Html5Qrcode.getCameras();
        let camToUse = { facingMode: "environment" } as any;
        
        if (devices && devices.length > 0) {
          setCameras(devices);
          const activeCamId = selectedCameraId || devices[0].id;
          if (!selectedCameraId) setSelectedCameraId(devices[0].id);
          camToUse = activeCamId;
        }

        await html5QrCode.start(
          camToUse,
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
            processScannedCodeRef.current(decodedText);
          },
          () => {}
        );
      }, 150);
    } catch (err: any) {
      console.error("Scanner error:", err);
      setCameraError(err?.message || "Failed to start camera. Please check permissions.");
      setScanStatus("error");
      if (html5QrCodeRef.current) {
        html5QrCodeRef.current.clear();
        html5QrCodeRef.current = null;
      }
    }
  };

  const stopScanner = async () => {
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
  };

  const handleCameraChange = async (deviceId: string) => {
    setSelectedCameraId(deviceId);
    if (scanStatus === "scanning") {
      await stopScanner();
      // small delay to let camera release
      setTimeout(() => startScanner(), 300);
    }
  };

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

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-800 tracking-tight flex items-center gap-3">
            <CheckCircle2 className="h-8 w-8 text-emerald-500" />
            Faculty Attendance
          </h1>
          <p className="text-slate-500 mt-1 font-medium">Scan Staff ID card barcode to log Check In / Check Out</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-6">
          <Card className="border-emerald-100 shadow-md">
            <CardHeader className="bg-emerald-50/50 border-b border-emerald-100 pb-4">
              <CardTitle className="text-lg flex items-center gap-2">
                <Camera className="h-5 w-5 text-emerald-600" />
                Barcode Scanner
              </CardTitle>
              <CardDescription>Position the barcode on the staff ID card within the frame.</CardDescription>
              {cameras.length > 1 && (
                <div className="mt-4 pt-4 border-t border-emerald-100/50">
                  <label className="text-sm font-semibold text-emerald-800 block mb-2">Select Camera</label>
                  <Select value={selectedCameraId} onValueChange={handleCameraChange}>
                    <SelectTrigger className="w-full bg-white border-emerald-200 focus:ring-emerald-500">
                      <SelectValue placeholder="Choose camera" />
                    </SelectTrigger>
                    <SelectContent>
                      {cameras.map((cam) => (
                        <SelectItem key={cam.id} value={cam.id}>
                          {cam.label || `Camera ${cam.id.substring(0, 5)}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </CardHeader>
            <CardContent className="pt-6 space-y-6">
              <div className="bg-black/5 rounded-2xl overflow-hidden relative min-h-[300px] flex items-center justify-center border-2 border-dashed border-slate-300">
                {scanStatus === "scanning" && (
                  <div className="absolute inset-0 z-10 p-2">
                    <div id="attendance-scanner-reader" className="w-full h-full rounded-xl overflow-hidden shadow-inner" />
                  </div>
                )}

                {scanStatus === "idle" && (
                  <div className="text-center space-y-4 p-6 relative z-20">
                    <div className="mx-auto w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-sm text-slate-400">
                      <Camera className="h-8 w-8" />
                    </div>
                    <div>
                      <p className="text-slate-600 font-medium">Camera is inactive</p>
                      <p className="text-sm text-slate-400 mt-1">Click below to start scanning</p>
                    </div>
                  </div>
                )}

                {scanStatus === "error" && (
                  <div className="text-center space-y-3 p-6 text-red-500 relative z-20">
                    <X className="h-10 w-10 mx-auto opacity-50" />
                    <p className="font-medium text-sm px-4">{cameraError}</p>
                  </div>
                )}
              </div>

              <div className="flex gap-3">
                {scanStatus === "idle" ? (
                  <Button onClick={startScanner} className="flex-1 bg-emerald-600 hover:bg-emerald-700 h-12 text-md font-bold">
                    <Camera className="h-5 w-5 mr-2" /> Start Scanner
                  </Button>
                ) : (
                  <Button onClick={stopScanner} variant="destructive" className="flex-1 h-12 text-md font-bold">
                    <X className="h-5 w-5 mr-2" /> Stop Scanner
                  </Button>
                )}
                {scanStatus === "error" && (
                  <Button onClick={startScanner} variant="outline" className="flex-1 h-12 text-md font-bold border-emerald-200 text-emerald-700 hover:bg-emerald-50">
                    <RefreshCcw className="h-5 w-5 mr-2" /> Retry
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="shadow-sm border-slate-200 h-full flex flex-col">
            <CardHeader className="border-b bg-slate-50/50 flex flex-row items-center justify-between pb-4">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Clock className="h-5 w-5 text-indigo-500" />
                  Today's Logs
                </CardTitle>
                <CardDescription>Live attendance feed for today</CardDescription>
              </div>
              <Badge variant="outline" className="bg-indigo-50 text-indigo-700 hover:bg-indigo-50 border-indigo-200">
                {recentLogs.length} Scans
              </Badge>
            </CardHeader>
            <CardContent className="p-0 flex-1 overflow-hidden flex flex-col">
              <div className="overflow-y-auto flex-1 max-h-[500px]">
                {loadingHistory ? (
                  <div className="p-8 text-center text-slate-400">Loading history...</div>
                ) : recentLogs.length === 0 ? (
                  <div className="p-12 text-center text-slate-400 flex flex-col items-center">
                    <Users className="h-12 w-12 opacity-20 mb-3" />
                    <p>No attendance logs for today yet.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {recentLogs.map((log) => {
                      const date = log.timestamp?.toDate ? log.timestamp.toDate() : new Date();
                      return (
                        <div key={log.id} className="p-4 flex items-center justify-between hover:bg-slate-50 transition-colors">
                          <div>
                            <p className="font-bold text-slate-800">{log.name}</p>
                            <div className="flex items-center gap-2 text-xs text-slate-500 mt-1 font-medium">
                              <span className="uppercase tracking-wider">{log.staffId}</span>
                              <span>•</span>
                              <span className="capitalize">{log.role}</span>
                            </div>
                          </div>
                          <div className="text-right flex flex-col items-end">
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              log.type === 'check-in' ? 'bg-emerald-100 text-emerald-700' : 'bg-orange-100 text-orange-700'
                            }`}>
                              {log.type === 'check-in' ? 'IN' : 'OUT'}
                            </span>
                            <p className="text-xs text-slate-400 mt-1.5 font-semibold">
                              {date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
