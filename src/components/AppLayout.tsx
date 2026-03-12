import { Outlet } from "react-router-dom";
import { TopNav } from "@/components/TopNav";

export default function AppLayout() {
  return (
    <div className="min-h-screen flex flex-col w-full bg-background">
      <TopNav />
      <main className="flex-1 w-full">
        <Outlet />
      </main>
    </div>
  );
}
