import { Outlet } from "react-router-dom";
import { TopNav } from "@/components/TopNav";

export default function AppLayout() {
  return (
    <div className="min-h-screen flex flex-col w-full bg-background">
      <TopNav />
      <main className="flex-1 w-full px-3 py-4 sm:px-4 sm:py-5 lg:px-6 lg:py-6 relative">
        {/* Subtle dot pattern background */}
        <div className="absolute inset-0 bg-dots opacity-30 pointer-events-none" />
        <div className="relative z-10">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
