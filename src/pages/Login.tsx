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
            {/* Left Side - Illustration */}
            <div className="hidden lg:flex bg-gradient-to-b from-purple-600 via-purple-500 to-purple-700 relative overflow-hidden items-center justify-center p-8">
              {/* Decorative Elements */}
              <div className="absolute top-0 right-0 w-96 h-96 bg-purple-400/20 rounded-full -mr-48 -mt-48"></div>
              <div className="absolute bottom-0 left-0 w-72 h-72 bg-purple-400/10 rounded-full -ml-36 -mb-36"></div>

              {/* SVG Illustration */}
              <svg
                viewBox="0 0 400 400"
                className="w-full h-full max-w-sm relative z-10"
                xmlns="http://www.w3.org/2000/svg"
              >
                {/* Main decorative shape */}
                <path
                  d="M50 150 Q100 100, 150 120 Q200 80, 250 140 Q280 100, 300 180 Q320 240, 280 300 Q240 340, 150 330 Q80 320, 50 250 Z"
                  fill="rgba(255,255,255,0.1)"
                  stroke="rgba(255,255,255,0.3)"
                  strokeWidth="2"
                />

                {/* Student Figure 1 */}
                <g transform="translate(80, 180)">
                  {/* Head */}
                  <circle cx="0" cy="-30" r="12" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" fill="none" />
                  {/* Body */}
                  <line x1="0" y1="-18" x2="0" y2="20" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                  {/* Arms */}
                  <line x1="0" y1="-10" x2="-15" y2="0" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                  <line x1="0" y1="-10" x2="15" y2="0" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                  {/* Legs */}
                  <line x1="0" y1="20" x2="-8" y2="35" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                  <line x1="0" y1="20" x2="8" y2="35" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                  {/* Book */}
                  <rect x="-12" y="5" width="10" height="15" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" fill="none" />
                </g>

                {/* Student Figure 2 */}
                <g transform="translate(200, 160)">
                  {/* Head */}
                  <circle cx="0" cy="-30" r="12" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" fill="none" />
                  {/* Body */}
                  <line x1="0" y1="-18" x2="0" y2="20" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                  {/* Arms */}
                  <line x1="0" y1="-10" x2="-15" y2="0" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                  <line x1="0" y1="-10" x2="15" y2="5" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                  {/* Legs */}
                  <line x1="0" y1="20" x2="-8" y2="35" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                  <line x1="0" y1="20" x2="8" y2="35" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                  {/* Raised Hand */}
                  <circle cx="15" cy="-5" r="3" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" fill="none" />
                </g>

                {/* Math symbols - scattered decoratively */}
                <text x="120" y="80" fontSize="24" fill="rgba(255,255,255,0.3)" fontFamily="serif">
                  ∫
                </text>
                <text x="260" y="120" fontSize="20" fill="rgba(255,255,255,0.2)" fontFamily="serif">
                  √
                </text>
                <text x="90" y="250" fontSize="18" fill="rgba(255,255,255,0.2)" fontFamily="serif">
                  π
                </text>
                <text x="280" y="280" fontSize="22" fill="rgba(255,255,255,0.25)" fontFamily="serif">
                  Σ
                </text>
              </svg>
            </div>

            {/* Right Side - Login Form */}
            <div className="flex flex-col justify-center p-8 lg:p-12">
              {/* Logo and Header */}
              <div className="text-center mb-8">
                <div className="flex justify-center mb-4">
                  <div className="w-20 h-20 bg-gradient-to-br from-blue-500 to-blue-600 rounded-full flex items-center justify-center shadow-lg">
                    <div className="text-3xl font-bold text-white">🎓</div>
                  </div>
                </div>
                <h1 className="text-3xl font-bold text-slate-900 tracking-tight">
                  School Education Department
                </h1>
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
