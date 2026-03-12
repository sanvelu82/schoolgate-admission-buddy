import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import AppLayout from "@/components/AppLayout";
import Dashboard from "./pages/Dashboard";
import Admission from "./pages/Index";
import Students from "./pages/Students";
import FeeManagement from "./pages/FeeManagement";
import FeeStructure from "./pages/FeeStructure";
import Attendance from "./pages/Attendance";
import Transport from "./pages/Transport";
import Faculty from "./pages/Faculty";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/admission" element={<Admission />} />
            <Route path="/students" element={<Students />} />
            <Route path="/fees" element={<FeeManagement />} />
            <Route path="/fee-structure" element={<FeeStructure />} />
            <Route path="/attendance" element={<Attendance />} />
            <Route path="/transport" element={<Transport />} />
            <Route path="/faculty" element={<Faculty />} />
            <Route path="/faculty/teachers" element={<Faculty role="teacher" />} />
            <Route path="/faculty/drivers" element={<Faculty role="driver" />} />
            <Route path="/faculty/staff" element={<Faculty role="support" />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
