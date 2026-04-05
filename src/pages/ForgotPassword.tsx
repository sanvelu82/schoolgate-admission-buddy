import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, MailCheck } from "lucide-react";
import { toast } from "sonner";

const ForgotPassword = () => {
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
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <div className="bg-white rounded-2xl shadow-2xl p-8 text-center">
            <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <MailCheck className="h-8 w-8 text-emerald-600" />
            </div>
            <h2 className="text-2xl font-bold text-slate-900 mb-2">
              Check Your Email
            </h2>
            <p className="text-slate-600 mb-6">
              We've sent password reset instructions to <strong>{email}</strong>
            </p>
            <p className="text-sm text-slate-500 mb-6">
              Please contact your school administrator if you don't receive the email within a few minutes.
            </p>
            <p className="text-xs text-slate-500 mb-6 bg-blue-50 p-3 rounded-lg">
              <strong>Administrator Contact:</strong><br />
              Email: svvhitech2014@gmail.com<br />
              Phone: +91 9942127827
            </p>
            <Button
              onClick={() => navigate("/login")}
              className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
            >
              Back to Login
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-2xl p-8">
          {/* Header */}
          <button
            onClick={() => navigate("/login")}
            className="flex items-center gap-2 text-blue-600 hover:text-blue-700 mb-6 font-medium"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Login
          </button>

          <h1 className="text-3xl font-bold text-slate-900 mb-2">
            Forgot Password?
          </h1>
          <p className="text-slate-600 mb-6">
            Enter your email address and we'll help you reset your password.
          </p>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email" className="text-slate-700 font-semibold">
                Email Address <span className="text-red-500">*</span>
              </Label>
              <Input
                id="email"
                type="email"
                placeholder="Enter your registered email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 rounded-lg border-slate-300 focus:ring-blue-500 focus:border-blue-500"
                disabled={loading}
              />
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
            >
              {loading ? "Sending..." : "Send Reset Link"}
            </Button>
          </form>

          {/* Help Section */}
          <div className="mt-8 pt-6 border-t border-slate-200 space-y-3">
            <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
              Need immediate help?
            </p>
            <div className="bg-blue-50 p-4 rounded-lg space-y-2">
              <p className="text-sm text-slate-700">
                <span className="font-semibold">Email:</span> admin@svvhitech.com
              </p>
              <p className="text-sm text-slate-700">
                <span className="font-semibold">Phone:</span> +91 9876543210
              </p>
              <p className="text-sm text-slate-700">
                <span className="font-semibold">Hours:</span> Mon-Fri, 9 AM - 5 PM
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ForgotPassword;
