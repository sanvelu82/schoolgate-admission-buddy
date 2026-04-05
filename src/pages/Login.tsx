import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { authService } from "@/lib/authService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ROLE_OPTIONS = ["Admin", "Principal", "Accountant", "Receptionist", "Teacher", "Staff"];

const Login = () => {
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
      window.location.href = "/";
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
      window.location.href = "/";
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
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-5xl">
        <div className="bg-white rounded-2xl shadow-2xl overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-0">
            {/* Left Side - Clean School Banner */}
            <div className="hidden lg:flex relative overflow-hidden p-10 text-white bg-[linear-gradient(160deg,#0f3d5f_0%,#0f5b85_50%,#136f63_100%)]">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_20%,rgba(255,255,255,0.22),transparent_36%),radial-gradient(circle_at_82%_84%,rgba(255,255,255,0.14),transparent_34%)]" />

              <div className="relative z-10 flex h-full w-full flex-col justify-between">
                <div>
                  <p className="inline-flex rounded-full border border-white/30 bg-white/10 px-4 py-1.5 text-[11px] uppercase tracking-[0.18em] text-cyan-100">
                    School Management Portal
                  </p>

                  <h2 className="mt-6 text-4xl font-bold leading-tight tracking-[0.01em]">
                    One Platform.
                    <br />
                    Every School Task.
                  </h2>

                  <p className="mt-5 max-w-sm text-sm leading-6 text-cyan-50/95">
                    Login to manage admissions, fees, attendance, and QR-based stock distribution with confidence.
                  </p>
                </div>

                <div className="rounded-2xl border border-white/25 bg-white/10 p-5 backdrop-blur-sm">
                  <div className="flex items-center gap-4">
                    <img
                      src="/school-logo.png"
                      alt="SRI VINAYAGA VIDYALAYA"
                      className="h-12 w-auto object-contain"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                    <div>
                      <p className="text-xs tracking-[0.14em] uppercase text-cyan-100">SRI VINAYAGA VIDYALAYA</p>
                      <p className="mt-1 text-sm text-white/95">Education Management Information System</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Side - Login Form */}
            <div className="flex flex-col justify-center p-8 lg:p-12">
              {/* Logo and Header */}
              <div className="text-center mb-8 px-2">
                <div className="flex justify-center mb-4">
                  <img
                    src="/school-logo.png"
                    alt="SRI VINAYAGA VIDYALAYA Logo"
                    className="h-20 w-auto max-w-[240px] object-contain"
                    loading="eager"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="flex justify-center">
                  <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-[0.12em] whitespace-nowrap text-center inline-block">
                    SRI VINAYAGA VIDYALAYA
                  </h1>
                </div>
                <p className="text-slate-600 mt-2 font-medium">
                  Education Management Information System
                </p>
              </div>

              {/* Login Form */}
              <form onSubmit={handleLogin} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="username" className="text-slate-700 font-semibold">
                    User Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="username"
                    type="text"
                    placeholder="Enter your email or username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="h-11 rounded-lg border-slate-300 focus:ring-blue-500 focus:border-blue-500 placeholder:text-slate-400"
                    disabled={loading}
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password" className="text-slate-700 font-semibold">
                      Password <span className="text-red-500">*</span>
                    </Label>
                    <Link
                      to="/forgot-password"
                      className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                    >
                      Forgot?
                    </Link>
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-11 rounded-lg border-slate-300 focus:ring-blue-500 focus:border-blue-500 placeholder:text-slate-400 pr-10"
                      disabled={loading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 transition"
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
                  className="w-full h-11 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-lg transition-all active:scale-95"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Logging in...
                    </>
                  ) : (
                    "Login"
                  )}
                </Button>
              </form>

              {/* Footer */}
              <div className="mt-8 pt-6 border-t border-slate-200">
                <p className="text-xs text-slate-600 text-center">
                  For security issues, please contact your administrator
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Welcome Text */}
        <div className="text-center mt-6">
          <p className="text-slate-600">
            Welcome to the School Management System
          </p>
        </div>
      </div>

      {/* First-Time Enrollment Dialog */}
      <Dialog open={showEnrollment} onOpenChange={setShowEnrollment}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Complete Your Profile</DialogTitle>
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
                <SelectTrigger id="enroll-role">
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
                      className="h-12 w-12 text-center text-lg font-bold"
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
                className="w-full"
              >
                Back to Name and Role
              </Button>
            )}

            <Button
              type="submit"
              disabled={enrollLoading}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold"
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
