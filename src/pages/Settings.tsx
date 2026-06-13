import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import {
  getAllDevices,
  getUserDevices,
  getDeviceSession,
  blockDevice,
  unblockDevice,
  removeDevice,
  logoutAllDevicesExceptCurrentGlobal,
  logoutAllDevicesExceptCurrent,
  type DeviceSession,
} from "@/lib/deviceService";
import { authService } from "@/lib/authService";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Monitor, Smartphone, Wifi, Clock, LogOut, Lock, LockOpen, Trash2, LogOutIcon } from "lucide-react";
import { toast } from "sonner";

export const Settings = () => {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [alertOpen, setAlertOpen] = useState(false);
  const [alertAction, setAlertAction] = useState<{
    type: "block" | "unblock" | "remove" | "logoutAll";
    device?: DeviceSession;
  } | null>(null);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !user?.email) {
      navigate("/login");
      return;
    }

    loadDevices();
  }, [user, isAuthenticated, navigate]);

  const isAdmin = (user?.role || "").toLowerCase() === "admin";

  const loadDevices = async () => {
    try {
      if (user?.email) {
        let loaded: DeviceSession[] = [];
        if (isAdmin) {
          loaded = await getAllDevices();
        } else {
          const currentDeviceId = authService.getDeviceId();
          const session = await getDeviceSession(user.email, currentDeviceId);
          loaded = session ? [session] : [];
        }
        setDevices(loaded);
      }
    } catch (error) {
      console.error("Failed to load devices:", error);
      toast.error("Failed to load device list");
    } finally {
      setLoading(false);
    }
  };

  const handleBlockDevice = async (device: DeviceSession) => {
    setAlertAction({ type: "block", device });
    setAlertOpen(true);
  };

  const handleUnblockDevice = async (device: DeviceSession) => {
    setAlertAction({ type: "unblock", device });
    setAlertOpen(true);
  };

  const handleRemoveDevice = async (device: DeviceSession) => {
    setAlertAction({ type: "remove", device });
    setAlertOpen(true);
  };

  const handleLogoutAllOthers = () => {
    setAlertAction({ type: "logoutAll" });
    setAlertOpen(true);
  };

  const confirmAction = async () => {
    if (!alertAction || !user?.email) return;

    if (!isAdmin) {
      toast.error("Only Admin can manage device access.");
      setAlertOpen(false);
      setAlertAction(null);
      return;
    }

    setProcessing(true);
    try {
      switch (alertAction.type) {
        case "block":
          if (alertAction.device) {
            await blockDevice(alertAction.device.adminEmail, alertAction.device.deviceId);
            toast.success(`Device "${alertAction.device.deviceName}" has been blocked`);
          }
          break;
        case "unblock":
          if (alertAction.device) {
            await unblockDevice(alertAction.device.adminEmail, alertAction.device.deviceId);
            toast.success(`Device "${alertAction.device.deviceName}" has been unblocked`);
          }
          break;
        case "remove":
          if (alertAction.device) {
            if (alertAction.device.deviceId === authService.getDeviceId()) {
              toast.error("Cannot remove your current device");
              setProcessing(false);
              setAlertOpen(false);
              return;
            }
            await removeDevice(alertAction.device.adminEmail, alertAction.device.deviceId);
            toast.success(`Device "${alertAction.device.deviceName}" has been removed`);
          }
          break;
        case "logoutAll":
          if (isAdmin) {
            await logoutAllDevicesExceptCurrentGlobal(authService.getDeviceId());
          } else {
            await logoutAllDevicesExceptCurrent(user.email, authService.getDeviceId());
          }
          toast.success("All other devices have been logged out");
          break;
      }

      setAlertOpen(false);
      setAlertAction(null);
      await loadDevices();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Action failed";
      toast.error(message);
    } finally {
      setProcessing(false);
    }
  };

  const currentDeviceId = authService.getDeviceId();
  const currentDevice = devices.find((d) => d.deviceId === currentDeviceId);

  const getDeviceIcon = (deviceName: string) => {
    if (deviceName.toLowerCase().includes("mobile") || deviceName.toLowerCase().includes("iphone")) {
      return <Smartphone className="h-4 w-4" />;
    }
    return <Monitor className="h-4 w-4" />;
  };

  const formatDate = (date: any) => {
    if (!date) return "Unknown";
    try {
      const d = date.toDate ? date.toDate() : new Date(date);
      return d.toLocaleDateString() + " " + d.toLocaleTimeString();
    } catch {
      return "Unknown";
    }
  };

  if (loading) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <Card>
          <CardContent className="pt-6">Loading...</CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Account Settings & Security</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage your account, devices, and security settings.</p>
      </div>

      {/* Account Info */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Account Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase">Email</p>
              <p className="text-sm font-mono mt-1">{user?.email}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase">Name</p>
              <p className="text-sm">{user?.displayName || "Not set"}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase">Role</p>
              <p className="text-sm">{user?.role || "Staff"}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase">Scope</p>
              <p className="text-sm">{isAdmin ? "All users" : "My devices only"}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Devices Section */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-lg">{isAdmin ? "All User Device Sessions" : "Active Sessions"}</CardTitle>
          {isAdmin && devices.length > 1 && (
            <Button
              onClick={handleLogoutAllOthers}
              variant="outline"
              size="sm"
              className="border-red-300 text-red-700 hover:bg-red-50"
            >
              <LogOutIcon className="h-4 w-4 mr-2" />
              Logout All Others
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {devices.length === 0 ? (
            <p className="text-sm text-muted-foreground">No active sessions</p>
          ) : (
            <div className="space-y-3">
              {devices.map((device) => {
                const isCurrent = device.deviceId === currentDeviceId;
                return (
                  <div
                    key={device.id}
                    className={`flex items-start justify-between p-4 rounded-lg border transition-colors ${
                      isCurrent
                        ? "bg-blue-50 border-blue-200"
                        : device.isBlocked
                          ? "bg-red-50 border-red-200 opacity-60"
                          : "bg-slate-50 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <div className="flex items-start gap-4 flex-1">
                      <div className="pt-1">{getDeviceIcon(device.deviceName)}</div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <p className="font-semibold text-sm text-slate-900">{device.deviceName}</p>
                          {isCurrent && (
                            <Badge className="bg-blue-600 text-white text-xs">Current</Badge>
                          )}
                          {device.isBlocked && (
                            <Badge className="bg-red-600 text-white text-xs">Blocked</Badge>
                          )}
                          {device.userRole && (
                            <Badge variant="outline" className="text-xs">{device.userRole}</Badge>
                          )}
                        </div>
                        <div className="space-y-1 text-xs text-muted-foreground">
                          <p className="text-xs">
                            User: <span className="font-medium text-slate-700">{device.userName || "Not enrolled"}</span>
                            {" | "}
                            <span className="font-mono">{device.adminEmail}</span>
                          </p>
                          <div className="flex items-center gap-1">
                            <Wifi className="h-3 w-3" />
                            IP: {device.ipAddress}
                          </div>
                          <div className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            Last active: {formatDate(device.lastActivityTime)}
                          </div>
                          <p className="text-xs">Login: {formatDate(device.loginTime)}</p>
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex gap-2 ml-4 flex-shrink-0">
                      {isAdmin && !isCurrent && (
                        <>
                          {device.isBlocked ? (
                            <Button
                              onClick={() => handleUnblockDevice(device)}
                              variant="outline"
                              size="sm"
                              className="border-green-300 text-green-700 hover:bg-green-50"
                              disabled={processing}
                            >
                              <LockOpen className="h-3.5 w-3.5" />
                            </Button>
                          ) : (
                            <Button
                              onClick={() => handleBlockDevice(device)}
                              variant="outline"
                              size="sm"
                              className="border-yellow-300 text-yellow-700 hover:bg-yellow-50"
                              disabled={processing}
                            >
                              <Lock className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          <Button
                            onClick={() => handleRemoveDevice(device)}
                            variant="outline"
                            size="sm"
                            className="border-red-300 text-red-700 hover:bg-red-50"
                            disabled={processing}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Security Info */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Security Tips</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex gap-3">
            <div className="w-2 h-2 rounded-full bg-blue-600 mt-1.5 flex-shrink-0" />
            <p>Regularly review your active sessions and block any unrecognized devices</p>
          </div>
          <div className="flex gap-3">
            <div className="w-2 h-2 rounded-full bg-blue-600 mt-1.5 flex-shrink-0" />
            <p>Use strong, unique passwords for your account</p>
          </div>
          <div className="flex gap-3">
            <div className="w-2 h-2 rounded-full bg-blue-600 mt-1.5 flex-shrink-0" />
            <p>Log out from devices you no longer use</p>
          </div>
          <div className="flex gap-3">
            <div className="w-2 h-2 rounded-full bg-blue-600 mt-1.5 flex-shrink-0" />
            <p>Contact your administrator if you see unauthorized devices</p>
          </div>
        </CardContent>
      </Card>

      {/* Alert Dialog */}
      <AlertDialog open={alertOpen} onOpenChange={setAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {alertAction?.type === "block" && "Block Device?"}
              {alertAction?.type === "unblock" && "Unblock Device?"}
              {alertAction?.type === "remove" && "Remove Device?"}
              {alertAction?.type === "logoutAll" && "Logout All Other Devices?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {alertAction?.type === "block" &&
                `This device (${alertAction.device?.deviceName}) will be blocked from logging in.`}
              {alertAction?.type === "unblock" &&
                `This device (${alertAction.device?.deviceName}) will be unblocked and can login again.`}
              {alertAction?.type === "remove" &&
                `This session will be terminated and removed. You'll need to login again on this device.`}
              {alertAction?.type === "logoutAll" &&
                "All other devices will be logged out. Only your current device will remain logged in."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex gap-3 justify-end">
            <AlertDialogCancel disabled={processing}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmAction} disabled={processing}>
              {processing ? "Processing..." : "Confirm"}
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Settings;
