import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { authService } from "@/lib/authService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";

const Login = () => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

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
      await authService.login(username, password);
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
                      src="https://i.ibb.co/qYxNQQPx/Picture2.png"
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
                    src="https://i.ibb.co/qYxNQQPx/Picture2.png"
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
    </div>
  );
};

export default Login;
