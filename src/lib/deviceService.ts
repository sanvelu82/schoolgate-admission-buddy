import {
  collection,
  addDoc,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  query,
  where,
  getDoc,
  serverTimestamp,
  type Firestore,
} from "firebase/firestore";
import { db } from "./firebase";

const ADMIN_COLLECTION = "adminUsers";
const DEVICES_COLLECTION = "adminDevices";

export interface AdminUser {
  id?: string;
  email: string;
  name: string;
  role: string; // "Admin", "Principal", "Accountant", "Receptionist", etc.
  enrolledAt?: any;
  createdAt?: any;
}

export interface DeviceSession {
  id?: string;
  adminEmail: string;
  deviceId: string;
  deviceName: string; // "Chrome on Windows", "Safari on Mac", etc.
  userName?: string;
  userRole?: string;
  ipAddress: string;
  userAgent: string;
  isBlocked: boolean;
  loginTime: any;
  lastActivityTime: any;
  createdAt?: any;
  updatedAt?: any;
}

export interface FirstTimeEnrollmentData {
  name: string;
  email: string;
  role: string;
}

// ─── Device Identification ──────────────────────────────────────────────────

export function generateDeviceId(): string {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.textBaseline = "top";
    ctx.font = "14px 'Arial'";
    ctx.textBaseline = "top";
    ctx.fillText("schoolgate", 2, 2);
  }
  return canvas.toDataURL().slice(-20) + Math.random().toString(36).slice(2, 11);
}

export function getDeviceName(): string {
  const ua = navigator.userAgent;
  const browser = ua.includes("Chrome")
    ? "Chrome"
    : ua.includes("Safari")
      ? "Safari"
      : ua.includes("Firefox")
        ? "Firefox"
        : ua.includes("Edge")
          ? "Edge"
          : "Browser";
  const os = ua.includes("Windows")
    ? "Windows"
    : ua.includes("Mac")
      ? "Mac"
      : ua.includes("Linux")
        ? "Linux"
        : "Device";
  return `${browser} on ${os}`;
}

export async function getClientIp(): Promise<string> {
  try {
    const response = await fetch("https://api.ipify.org?format=json");
    const data = await response.json();
    return data.ip || "Unknown";
  } catch {
    return "Unknown";
  }
}

// ─── Admin User Management ──────────────────────────────────────────────────

export async function enrollAdminUser(data: FirstTimeEnrollmentData): Promise<AdminUser> {
  const adminPayload: AdminUser = {
    email: data.email.toLowerCase(),
    name: data.name.trim(),
    role: data.role.trim(),
    enrolledAt: new Date(),
    createdAt: serverTimestamp(),
  };

  const docRef = await addDoc(collection(db, ADMIN_COLLECTION), adminPayload);
  return { ...adminPayload, id: docRef.id };
}

export async function getAdminUser(email: string): Promise<AdminUser | null> {
  const q = query(collection(db, ADMIN_COLLECTION), where("email", "==", email.toLowerCase()));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return { ...snap.docs[0].data(), id: snap.docs[0].id } as AdminUser;
}

export async function updateAdminUser(email: string, updates: Partial<AdminUser>): Promise<void> {
  const user = await getAdminUser(email);
  if (!user?.id) throw new Error("Admin user not found");

  await updateDoc(doc(db, ADMIN_COLLECTION, user.id), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

// ─── Device Session Management ──────────────────────────────────────────────

export async function registerDevice(
  email: string,
  deviceId: string,
  ipAddress: string,
  deviceName?: string
): Promise<DeviceSession> {
  // Check if device already registered
  const existing = await getDeviceSession(email, deviceId);
  if (existing) {
    await updateDoc(doc(db, DEVICES_COLLECTION, existing.id!), {
      lastActivityTime: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...existing, lastActivityTime: new Date() };
  }

  // Register new device
  const sessionPayload: DeviceSession = {
    adminEmail: email.toLowerCase(),
    deviceId,
    deviceName: deviceName || getDeviceName(),
    userName: "",
    userRole: "",
    ipAddress,
    userAgent: navigator.userAgent,
    isBlocked: false,
    loginTime: serverTimestamp(),
    lastActivityTime: serverTimestamp(),
    createdAt: serverTimestamp(),
  };

  const docRef = await addDoc(collection(db, DEVICES_COLLECTION), sessionPayload);
  return { ...sessionPayload, id: docRef.id };
}

export async function getDeviceSession(email: string, deviceId: string): Promise<DeviceSession | null> {
  const q = query(
    collection(db, DEVICES_COLLECTION),
    where("adminEmail", "==", email.toLowerCase()),
    where("deviceId", "==", deviceId)
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return { ...snap.docs[0].data(), id: snap.docs[0].id } as DeviceSession;
}

export async function getUserDevices(email: string): Promise<DeviceSession[]> {
  const q = query(
    collection(db, DEVICES_COLLECTION),
    where("adminEmail", "==", email.toLowerCase())
  );
  const snap = await getDocs(q);
  const devices = snap.docs.map((doc) => ({ ...doc.data(), id: doc.id } as DeviceSession));

  // Sort client-side to avoid requiring a composite Firestore index.
  devices.sort((a, b) => {
    const aMillis = a.lastActivityTime?.toMillis?.() ?? 0;
    const bMillis = b.lastActivityTime?.toMillis?.() ?? 0;
    return bMillis - aMillis;
  });

  return devices;
}

export async function getAllDevices(): Promise<DeviceSession[]> {
  const snap = await getDocs(collection(db, DEVICES_COLLECTION));
  const devices = snap.docs.map((doc) => ({ ...doc.data(), id: doc.id } as DeviceSession));

  devices.sort((a, b) => {
    const aMillis = a.lastActivityTime?.toMillis?.() ?? 0;
    const bMillis = b.lastActivityTime?.toMillis?.() ?? 0;
    return bMillis - aMillis;
  });

  return devices;
}

export async function updateDeviceActivity(email: string, deviceId: string, knownDocId?: string): Promise<void> {
  // A caller that has just looked this session up passes its document id, so the
  // same lookup isn't repeated (saves one read per session check).
  if (knownDocId) {
    try {
      await updateDoc(doc(db, DEVICES_COLLECTION, knownDocId), {
        lastActivityTime: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      // Removed in the meantime: same as the lookup below finding no session.
      if ((error as { code?: string } | null)?.code === "not-found") return;
      throw error;
    }
    return;
  }

  const device = await getDeviceSession(email, deviceId);
  if (!device?.id) return;

  await updateDoc(doc(db, DEVICES_COLLECTION, device.id), {
    lastActivityTime: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateDeviceIdentity(
  email: string,
  deviceId: string,
  identity: { userName: string; userRole: string }
): Promise<void> {
  const device = await getDeviceSession(email, deviceId);
  if (!device?.id) throw new Error("Device not found");

  await updateDoc(doc(db, DEVICES_COLLECTION, device.id), {
    userName: identity.userName.trim(),
    userRole: identity.userRole.trim(),
    updatedAt: serverTimestamp(),
  });
}

export async function blockDevice(email: string, deviceId: string): Promise<void> {
  const device = await getDeviceSession(email, deviceId);
  if (!device?.id) throw new Error("Device not found");

  await updateDoc(doc(db, DEVICES_COLLECTION, device.id), {
    isBlocked: true,
    updatedAt: serverTimestamp(),
  });
}

export async function unblockDevice(email: string, deviceId: string): Promise<void> {
  const device = await getDeviceSession(email, deviceId);
  if (!device?.id) throw new Error("Device not found");

  await updateDoc(doc(db, DEVICES_COLLECTION, device.id), {
    isBlocked: false,
    updatedAt: serverTimestamp(),
  });
}

export async function removeDevice(email: string, deviceId: string): Promise<void> {
  const device = await getDeviceSession(email, deviceId);
  if (!device?.id) throw new Error("Device not found");

  await deleteDoc(doc(db, DEVICES_COLLECTION, device.id));
}

export async function forceLogoutDevice(email: string, deviceId: string): Promise<void> {
  await removeDevice(email, deviceId);
}

export async function logoutAllDevicesExceptCurrent(email: string, currentDeviceId: string): Promise<void> {
  const devices = await getUserDevices(email);
  for (const device of devices) {
    if (device.deviceId !== currentDeviceId) {
      await removeDevice(email, device.deviceId);
    }
  }
}

export async function logoutAllDevicesExceptCurrentGlobal(currentDeviceId: string): Promise<void> {
  const devices = await getAllDevices();

  for (const device of devices) {
    if (device.deviceId !== currentDeviceId && device.id) {
      await deleteDoc(doc(db, DEVICES_COLLECTION, device.id));
    }
  }
}
