import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import AppLayout from "@/components/AppLayout";
import Login from "./pages/Login";
import ForgotPassword from "./pages/ForgotPassword";
import Dashboard from "./pages/Dashboard";
import Admission from "./pages/Index";
import Students from "./pages/Students";
import FeeStructure from "./pages/FeeStructure";
import Attendance from "./pages/Attendance";
import Transport from "./pages/Transport";
import Faculty from "./pages/Faculty";
import FacultyAttendance from "./pages/FacultyAttendance";
import FacultyReport from "./pages/FacultyReport";
import StaffOnboarding from "./pages/StaffOnboarding";
import StockManagement from "./pages/StockManagement";
import Settings from "./pages/Settings";
import NotFound from "./pages/NotFound";

import Pickup from "./pages/Pickup";
import { FIREBASE_PROJECT_ID, hasPickup } from "@/lib/schoolProfileService";
import Notifications from "./pages/Notifications";
import AcademicCalendar from "./pages/AcademicCalendar";
import AppPinReset from "./pages/AppPinReset";
import Promotion from "./pages/Promotion";
import SchoolProfile from "./pages/SchoolProfile";
import Festivals from "./pages/Festivals";
import VerifyReceipt from "./pages/VerifyReceipt";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AuthProvider>
        <BrowserRouter
          future={{
            v7_startTransition: true,
            v7_relativeSplatPath: true,
          }}
        >
          <Routes>
            {/* Public Routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            {/* QR code on fee receipts: checks the login itself and shows "office use only" to others. */}
            <Route path="/v/:code" element={<VerifyReceipt />} />

            {/* Protected Routes */}
            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<Dashboard />} />
              <Route path="/admission" element={<Admission />} />
              <Route path="/students" element={<Students />} />
              <Route path="/promotion" element={<Promotion />} />
              {hasPickup(FIREBASE_PROJECT_ID) && <Route path="/pickup" element={<Pickup />} />}
              <Route path="/fees" element={<FeeStructure />} />
              <Route path="/fee-structure" element={<FeeStructure />} />
              <Route path="/attendance" element={<Attendance />} />
              <Route path="/transport" element={<Transport />} />
              <Route path="/stock" element={<StockManagement />} />
              <Route path="/faculty" element={<Faculty />} />
              <Route path="/faculty/attendance" element={<FacultyAttendance />} />
              <Route path="/faculty/report" element={<FacultyReport />} />
              <Route path="/faculty/teachers" element={<Faculty role="teacher" />} />
              <Route path="/faculty/staff" element={<Faculty role="support" />} />
              <Route path="/staff/new" element={<StaffOnboarding />} />
              <Route path="/staff/edit/:id" element={<StaffOnboarding />} />
              <Route path="/academic/calendar" element={<AcademicCalendar />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/app-pin" element={<AppPinReset />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/school-profile" element={<SchoolProfile />} />
              <Route path="/festivals" element={<Festivals />} />
            </Route>

            {/* Catch All */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
