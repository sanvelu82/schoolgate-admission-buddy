import { useLocation, Link } from "react-router-dom";
import { useEffect } from "react";
import { Home, ArrowLeft } from "lucide-react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen items-center justify-center p-6 relative overflow-hidden"
      style={{
        background: "linear-gradient(135deg, #0f0c29 0%, #1a1250 25%, #24243e 50%, #0f2027 100%)",
      }}
    >
      {/* Animated background orbs */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 rounded-full opacity-15 animate-orb-1"
          style={{ background: "radial-gradient(circle, #6366f1, transparent 70%)" }}
        />
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 rounded-full opacity-10 animate-orb-2"
          style={{ background: "radial-gradient(circle, #a855f7, transparent 70%)" }}
        />
      </div>

      <div className="relative z-10 text-center max-w-md animate-scale-in">
        {/* Large 404 */}
        <h1
          className="text-[120px] sm:text-[160px] font-black leading-none tracking-tighter text-gradient mb-2 select-none"
          style={{
            background: "linear-gradient(135deg, #818cf8, #a78bfa, #c084fc)",
            backgroundClip: "text",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
          }}
        >
          404
        </h1>

        <h2 className="text-xl sm:text-2xl font-bold text-white mb-3">
          Page Not Found
        </h2>
        <p className="text-indigo-200/70 mb-8 text-sm sm:text-base leading-relaxed">
          The page you're looking for doesn't exist or has been moved.
          Let's get you back on track.
        </p>

        <div className="flex items-center justify-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl btn-gradient font-semibold text-sm transition-all"
          >
            <Home className="h-4 w-4" />
            Go to Dashboard
          </Link>
          <button
            onClick={() => window.history.back()}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-white/20 bg-white/5 backdrop-blur-sm text-white/90 font-medium text-sm hover:bg-white/10 transition-all"
          >
            <ArrowLeft className="h-4 w-4" />
            Go Back
          </button>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
