import { Outlet } from "react-router-dom";
import { TopNav } from "@/components/TopNav";

export default function AppLayout() {
  return (
    <div className="min-h-screen flex flex-col w-full bg-background">
      <TopNav />
      <main className="flex-1 w-full px-3 py-4 sm:px-4 sm:py-5 lg:px-6 lg:py-6">
        <Outlet />
      </main>
    </div>
  );
}
