import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, MailCheck, Shield, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { useSchoolProfile } from "@/lib/schoolProfileService";

const ForgotPassword = () => {
  const school = useSchoolProfile();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email.trim()) {
      toast.error("Please enter your email address");
      return;
    }

    setLoading(true);
    try {
      // Simulate sending reset request
      await new Promise((resolve) => setTimeout(resolve, 1000));
      
      // In a real app, this would send an email
      console.log("Reset request sent for:", email);
      toast.success("Password reset request sent!");
      setSubmitted(true);

      // Redirect to login after 3 seconds
      setTimeout(() => navigate("/login"), 3000);
    } catch {
      toast.error("Failed to send reset request");
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden"
        style={{
          background: "linear-gradient(135deg, #0f0c29 0%, #1a1250 25%, #24243e 50%, #0f2027 100%)",
        }}
      >
        {/* Background orbs */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full opacity-20 animate-orb-1"
            style={{ background: "radial-gradient(circle, #6366f1, transparent 70%)" }}
          />
          <div className="absolute -bottom-40 -right-40 w-[500px] h-[500px] rounded-full opacity-15 animate-orb-2"
            style={{ background: "radial-gradient(circle, #a855f7, transparent 70%)" }}
          />
        </div>

        <div className="w-full max-w-md relative z-10 animate-scale-in">
          <div className="glass-card-strong rounded-3xl p-8 text-center"
            style={{ boxShadow: "0 25px 60px rgba(0,0,0,0.3)" }}
          >
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center mx-auto mb-5 shadow-lg animate-float">
              <MailCheck className="h-8 w-8 text-white" />
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 mb-2">
              Check Your Email
            </h2>
            <p className="text-slate-600 mb-6">
              We've sent password reset instructions to <strong className="text-indigo-600">{email}</strong>
            </p>
            <p className="text-sm text-slate-500 mb-6">
              Please contact your school administrator if you don't receive the email within a few minutes.
            </p>
            <div className="mb-6 p-4 rounded-xl bg-indigo-50/80 border border-indigo-100">
              <p className="text-xs font-semibold text-indigo-900 mb-1">School Contact</p>
              {school.contactEmail && <p className="text-xs text-indigo-700">Email: {school.contactEmail}</p>}
              {school.contactPhone && <p className="text-xs text-indigo-700">Phone: {school.contactPhone}</p>}
            </div>
            <Button
              onClick={() => navigate("/login")}
              className="w-full h-12 rounded-xl btn-gradient font-semibold text-base"
            >
              Back to Login
            </Button>
          </div>
        </div>
      </div>
    );
  }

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
        <div className="absolute top-1/3 right-1/4 w-48 h-48 rounded-full opacity-10 animate-orb-1"
          style={{ background: "radial-gradient(circle, #06b6d4, transparent 70%)", animationDelay: "3s" }}
        />
      </div>

      <div className="w-full max-w-md relative z-10">
        <div className="glass-card-strong rounded-3xl p-8 animate-scale-in"
          style={{ boxShadow: "0 25px 60px rgba(0,0,0,0.3)" }}
        >
          {/* Header */}
          <button
            onClick={() => navigate("/login")}
            className="flex items-center gap-2 text-indigo-600 hover:text-indigo-700 mb-6 font-medium text-sm transition-colors group"
          >
            <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
            Back to Login
          </button>

          <div className="flex items-center gap-3 mb-2">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-md">
              <KeyRound className="h-5 w-5 text-white" />
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900">
              Forgot Password?
            </h1>
          </div>
          <p className="text-slate-500 mb-7 text-sm leading-relaxed">
            Enter your email address and we'll help you reset your password.
          </p>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email" className="text-slate-700 font-semibold text-sm">
                Email Address <span className="text-red-500">*</span>
              </Label>
              <Input
                id="email"
                type="email"
                placeholder="Enter your registered email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 rounded-xl border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-all duration-200"
                disabled={loading}
              />
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-xl btn-gradient font-semibold text-base transition-all active:scale-[0.98]"
            >
              {loading ? "Sending..." : "Send Reset Link"}
            </Button>
          </form>

          {/* Help Section */}
          <div className="mt-8 pt-6 border-t border-slate-100">
            <div className="flex items-center gap-2 mb-3">
              <Shield className="h-3.5 w-3.5 text-slate-400" />
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                Need Help?
              </p>
            </div>
            <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 p-4 space-y-1.5">
              {school.contactEmail && (
                <p className="text-sm text-slate-700">
                  <span className="font-semibold">Email:</span> {school.contactEmail}
                </p>
              )}
              {school.contactPhone && (
                <p className="text-sm text-slate-700">
                  <span className="font-semibold">Phone:</span> {school.contactPhone}
                </p>
              )}
              {!school.contactEmail && !school.contactPhone && (
                <p className="text-sm text-slate-700">Please contact your school office.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ForgotPassword;
