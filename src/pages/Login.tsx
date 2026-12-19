import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { authService } from "@/lib/authService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff, Loader2, GraduationCap, Users, IndianRupee, ClipboardCheck, Shield } from "lucide-react";
import { toast } from "sonner";
import { useSchoolProfile } from "@/lib/schoolProfileService";
import { isVerifyPath } from "@/lib/feeReceiptService";
import { pausedCopy, useLicenseStatus } from "@/lib/licenseService";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Back to the scanned receipt when the login was opened from there, else the dashboard. */
const afterLogin = () => {
  const next = new URLSearchParams(window.location.search).get("next");
  return isVerifyPath(next) ? next : "/";
};

const ROLE_OPTIONS = ["Admin", "Principal", "Accountant", "Receptionist", "Teacher", "Staff"];

const features = [
  { icon: GraduationCap, label: "Admissions", desc: "Streamlined student enrollment" },
  { icon: IndianRupee, label: "Fee Management", desc: "Digital fee collection & receipts" },
  { icon: ClipboardCheck, label: "Attendance", desc: "Real-time attendance tracking" },
  { icon: Users, label: "Faculty", desc: "Complete staff management" },
];

const Login = () => {
  const school = useSchoolProfile();
  const { status: licenseState } = useLicenseStatus();
  const paused = licenseState?.state === "paused" ? pausedCopy(licenseState) : null;
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showEnrollment, setShowEnrollment] = useState(false);
  const [enrollName, setEnrollName] = useState("");
  const [enrollRole, setEnrollRole] = useState("Admin");
  const [showAdminPinStep, setShowAdminPinStep] = useState(false);
  const [adminOtpDigits, setAdminOtpDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [enrollLoading, setEnrollLoading] = useState(false);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!username.trim()) {
      toast.error("Please enter your username or email");
      return;
    }

    if (!password.trim()) {
      toast.error("Please enter your password");
      return;
    }

    setLoading(true);
    try {
      const result = await authService.login(username, password);

      if (result.needsEnrollment) {
        toast.info("First-time login detected. Please complete your profile.");
        setShowAdminPinStep(false);
        setAdminOtpDigits(["", "", "", "", "", ""]);
        setShowEnrollment(true);
        setLoading(false);
        return;
      }

      toast.success("Login successful!");
      // Force page reload to update auth context
      window.location.href = afterLogin();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Login failed";
      toast.error(message);
      console.error("Login error:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleEnrollmentComplete = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!enrollName.trim()) {
      toast.error("Please enter your name");
      return;
    }

    if (!enrollRole) {
      toast.error("Please select your role");
      return;
    }

    const isAdminRole = enrollRole.toLowerCase() === "admin";
    if (isAdminRole && !showAdminPinStep) {
      setShowAdminPinStep(true);
      setTimeout(() => otpRefs.current[0]?.focus(), 0);
      return;
    }

    const adminPin = adminOtpDigits.join("");
    if (isAdminRole && adminPin.length !== 6) {
      toast.error("Please enter the 6-digit Admin PIN");
      return;
    }

    setEnrollLoading(true);
    try {
      await authService.enrollUser(username.toLowerCase(), enrollName.trim(), enrollRole, adminPin);
      toast.success("Profile created successfully!");
      window.location.href = afterLogin();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Enrollment failed";
      toast.error(message);
    } finally {
      setEnrollLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const digit = value.replace(/\D/g, "").slice(-1);
    const next = [...adminOtpDigits];
    next[index] = digit;
    setAdminOtpDigits(next);

    if (digit && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !adminOtpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const text = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!text) return;

    const next = ["", "", "", "", "", ""];
    text.split("").forEach((char, idx) => {
      next[idx] = char;
    });
    setAdminOtpDigits(next);

    const lastIndex = Math.min(text.length, 6) - 1;
    if (lastIndex >= 0) {
      otpRefs.current[lastIndex]?.focus();
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden"
      style={{
        background: "linear-gradient(135deg, #0f0c29 0%, #1a1250 25%, #24243e 50%, #0f2027 100%)",
      }}
    >
      {/* Animated background orbs */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full opacity-20 animate-orb-1"
          style={{ background: "radial-gradient(circle, #6366f1, transparent 70%)" }}
        />
        <div className="absolute -bottom-40 -right-40 w-[500px] h-[500px] rounded-full opacity-15 animate-orb-2"
          style={{ background: "radial-gradient(circle, #a855f7, transparent 70%)" }}
        />
        <div className="absolute top-1/4 right-1/4 w-64 h-64 rounded-full opacity-10 animate-orb-1"
          style={{ background: "radial-gradient(circle, #06b6d4, transparent 70%)", animationDelay: "4s" }}
        />
        {/* Floating dots */}
        {[...Array(6)].map((_, i) => (
          <div
            key={i}
            className="absolute w-1 h-1 rounded-full bg-white/20 animate-float"
            style={{
              left: `${15 + i * 15}%`,
              top: `${20 + (i % 3) * 25}%`,
              animationDelay: `${i * 0.8}s`,
              animationDuration: `${4 + i}s`,
            }}
          />
        ))}
      </div>

      <div className="w-full max-w-5xl relative z-10">
        <div className="glass-card-strong rounded-3xl overflow-hidden shadow-2xl"
          style={{ boxShadow: "0 25px 60px rgba(0,0,0,0.3), 0 0 120px rgba(99,102,241,0.08)" }}
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-0">
            {/* Left Side — Premium Banner */}
            <div className="hidden lg:flex relative overflow-hidden p-10 text-white animate-gradient-shift"
              style={{
                background: "linear-gradient(160deg, #1e1b4b 0%, #312e81 30%, #4338ca 60%, #3730a3 100%)",
                backgroundSize: "200% 200%",
              }}
            >
              {/* Decorative pattern overlay */}
              <div className="absolute inset-0 opacity-[0.04]" style={{
                backgroundImage: "radial-gradient(circle at 2px 2px, white 1px, transparent 0)",
                backgroundSize: "32px 32px",
              }} />
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_20%,rgba(255,255,255,0.12),transparent_40%),radial-gradient(circle_at_82%_84%,rgba(167,139,250,0.15),transparent_40%)]" />

              <div className="relative z-10 flex h-full w-full flex-col justify-between">
                <div>
                  <p className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-[11px] uppercase tracking-[0.2em] text-indigo-200 backdrop-blur-sm">
                    <Shield className="h-3 w-3" />
                    School Management Portal
                  </p>

                  <h2 className="mt-8 text-4xl font-extrabold leading-[1.15] tracking-tight">
                    One Platform.
                    <br />
                    <span className="text-gradient" style={{ background: "linear-gradient(135deg, #c7d2fe, #a5b4fc, #818cf8)", backgroundClip: "text", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                      Every School Task.
                    </span>
                  </h2>

                  <p className="mt-5 max-w-sm text-sm leading-relaxed text-indigo-100/80">
                    Manage admissions, fees, attendance, transport, and inventory — all in one intelligent platform.
                  </p>

                  {/* Feature grid */}
                  <div className="mt-8 grid grid-cols-2 gap-3">
                    {features.map((f, i) => (
                      <div
                        key={f.label}
                        className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 backdrop-blur-sm animate-slide-up"
                        style={{ animationDelay: `${300 + i * 100}ms`, opacity: 0 }}
                      >
                        <div className="h-8 w-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                          <f.icon className="h-4 w-4 text-indigo-200" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-white/95">{f.label}</p>
                          <p className="text-[10px] text-indigo-200/70 leading-tight">{f.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* School badge */}
                <div className="rounded-2xl border border-white/15 bg-white/8 p-4 backdrop-blur-sm mt-6">
                  <div className="flex items-center gap-4">
                    <img
                      src={school.logoUrl}
                      alt={school.name}
                      className="h-12 w-auto object-contain drop-shadow-lg"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                    <div>
                      <p className="text-[11px] tracking-[0.16em] uppercase text-indigo-200 font-medium">{school.name}</p>
                      <p className="mt-0.5 text-sm text-white/90 font-medium">Education Management System</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Side — Login Form */}
            <div className="flex flex-col justify-center p-8 lg:p-12 bg-white">
              {/* Logo and Header */}
              <div className="text-center mb-8 px-2 animate-slide-up" style={{ opacity: 0, animationDelay: "100ms" }}>
                <div className="flex justify-center mb-4">
                  <div className="relative">
                    <div className="absolute inset-0 rounded-2xl bg-indigo-100 blur-xl opacity-50" />
                    <img
                      src={school.logoUrl}
                      alt={`${school.name} logo`}
                      className="relative h-20 w-auto max-w-[240px] object-contain"
                      loading="eager"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 uppercase">
                  {school.name}
                </h1>
                <p className="text-sm text-slate-500 mt-1.5 font-medium">
                  Education Management Information System
                </p>
              </div>

              {paused && (
                <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
                  <p className="font-semibold">{paused.title}</p>
                  <p className="mt-1">{paused.text}</p>
                </div>
              )}

              {/* Login Form */}
              <form onSubmit={handleLogin} className="space-y-5 animate-slide-up" style={{ opacity: 0, animationDelay: "200ms" }}>
                <div className="space-y-2">
                  <Label htmlFor="username" className="text-slate-700 font-semibold text-sm">
                    User Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="username"
                    type="text"
                    placeholder="Enter your email or username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="h-12 rounded-xl border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 placeholder:text-slate-400 transition-all duration-200"
                    disabled={loading}
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password" className="text-slate-700 font-semibold text-sm">
                      Password <span className="text-red-500">*</span>
                    </Label>
                    <Link
                      to="/forgot-password"
                      className="text-xs text-indigo-600 hover:text-indigo-700 font-medium transition-colors"
                    >
                      Forgot Password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-12 rounded-xl border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 placeholder:text-slate-400 pr-11 transition-all duration-200"
                      disabled={loading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                      tabIndex={-1}
                    >
                      {showPassword ? (
                        <EyeOff className="h-5 w-5" />
                      ) : (
                        <Eye className="h-5 w-5" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-xl font-semibold text-base btn-gradient transition-all active:scale-[0.98]"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    "Sign In"
                  )}
                </Button>
              </form>

              {/* Footer */}
              <div className="mt-8 pt-6 border-t border-slate-100 animate-slide-up" style={{ opacity: 0, animationDelay: "400ms" }}>
                <div className="flex items-center justify-center gap-2">
                  <Shield className="h-3.5 w-3.5 text-slate-400" />
                  <p className="text-xs text-slate-500">
                    Secured portal — Contact administrator for access
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* First-Time Enrollment Dialog */}
      <Dialog open={showEnrollment} onOpenChange={setShowEnrollment}>
        <DialogContent className="sm:max-w-md rounded-2xl border-0 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">Complete Your Profile</DialogTitle>
            <DialogDescription>
              This is your first login. Please provide your details to continue.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleEnrollmentComplete} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="enroll-name" className="text-slate-700 font-semibold">
                Full Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="enroll-name"
                type="text"
                placeholder="Enter your full name"
                value={enrollName}
                onChange={(e) => setEnrollName(e.target.value)}
                className="h-11 rounded-xl border-slate-200 bg-slate-50/50"
                disabled={enrollLoading}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="enroll-role" className="text-slate-700 font-semibold">
                Role <span className="text-red-500">*</span>
              </Label>
              <Select
                value={enrollRole}
                onValueChange={(role) => {
                  setEnrollRole(role);
                  if (role.toLowerCase() !== "admin") {
                    setShowAdminPinStep(false);
                    setAdminOtpDigits(["", "", "", "", "", ""]);
                  }
                }}
                disabled={enrollLoading}
              >
                <SelectTrigger id="enroll-role" className="rounded-xl">
                  <SelectValue placeholder="Select your role" />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((role) => (
                    <SelectItem key={role} value={role}>
                      {role}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {showAdminPinStep && enrollRole.toLowerCase() === "admin" && (
              <div className="space-y-2">
                <Label className="text-slate-700 font-semibold">Enter Admin PIN</Label>
                <p className="text-xs text-slate-500">Type the 6-digit PIN to continue as Admin.</p>
                <div className="flex items-center justify-between gap-2">
                  {adminOtpDigits.map((digit, index) => (
                    <Input
                      key={index}
                      ref={(el) => {
                        otpRefs.current[index] = el;
                      }}
                      type="password"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      onChange={(e) => handleOtpChange(index, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(index, e)}
                      onPaste={handleOtpPaste}
                      className="h-12 w-12 text-center text-lg font-bold rounded-xl border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                      disabled={enrollLoading}
                    />
                  ))}
                </div>
              </div>
            )}

            {showAdminPinStep && enrollRole.toLowerCase() === "admin" && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowAdminPinStep(false);
                  setAdminOtpDigits(["", "", "", "", "", ""]);
                }}
                disabled={enrollLoading}
                className="w-full rounded-xl"
              >
                Back to Name and Role
              </Button>
            )}

            <Button
              type="submit"
              disabled={enrollLoading}
              className="w-full h-11 rounded-xl btn-gradient font-semibold"
            >
              {enrollLoading ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Creating Profile...
                </>
              ) : (
                "Continue"
              )}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Login;
