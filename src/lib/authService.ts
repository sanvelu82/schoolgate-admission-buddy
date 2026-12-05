import {
  generateDeviceId,
  getClientIp,
  registerDevice,
  updateDeviceActivity,
  getDeviceSession,
  updateDeviceIdentity,
} from "./deviceService";

// The username and password are checked by the `adminLogin` Cloud Function; the
// password lives only in Secret Manager. On success the website signs in to
// Firebase Auth with a custom token carrying role "admin", which the database
// rules and Cloud Functions check.
import { httpsCallable } from "firebase/functions";
import { signInWithCustomToken, signOut } from "firebase/auth";
import { auth, cloudFunctions } from "./firebase";

const DEVICE_ID_KEY = "schoolgate_deviceId";
const TOKEN_KEY = "authToken";
const USER_KEY = "authUser";
const USER_NAME_KEY = "authUserName";
const USER_ROLE_KEY = "authUserRole";
const AUTH_STATE_EVENT = "schoolgate-auth-state-changed";

function notifyAuthStateChanged() {
  window.dispatchEvent(new Event(AUTH_STATE_EVENT));
}

function getOrCreateDeviceId() {
  let deviceId = localStorage.getItem(DEVICE_ID_KEY);
  if (!deviceId) {
    deviceId = generateDeviceId();
    localStorage.setItem(DEVICE_ID_KEY, deviceId);
  }
  return deviceId;
}

export const authService = {
  login: async (username: string, password: string) => {
    const call = httpsCallable<{ username: string; password: string }, { token: string; username: string }>(
      cloudFunctions,
      "adminLogin",
    );
    const { data } = await call({ username: username.trim(), password });
    await signInWithCustomToken(auth, data.token);

    const deviceId = getOrCreateDeviceId();

    // Get IP address
    const ipAddress = await getClientIp();

    // Enforce device blocking before mutating session data
    const existingSession = await getDeviceSession(username.toLowerCase(), deviceId);
    if (existingSession?.isBlocked) {
      await signOut(auth).catch(() => {});
      throw new Error("This device is blocked. Contact the administrator.");
    }

    // Register device
    await registerDevice(username.toLowerCase(), deviceId, ipAddress);

    const deviceSession = await getDeviceSession(username.toLowerCase(), deviceId);
    const hasIdentity = !!(deviceSession?.userName && deviceSession?.userRole);
    const needsEnrollment = !hasIdentity;

    // Return user object
    // Only a "signed in" marker; the real session is the Firebase Auth user.
    const token = crypto.randomUUID();
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, username.toLowerCase());
    if (hasIdentity) {
      localStorage.setItem(USER_NAME_KEY, deviceSession!.userName || "");
      localStorage.setItem(USER_ROLE_KEY, deviceSession!.userRole || "");
    }
    notifyAuthStateChanged();

    return {
      email: username.toLowerCase(),
      displayName: deviceSession?.userName || "School User",
      role: deviceSession?.userRole || "Staff",
      token,
      deviceId,
      needsEnrollment,
    };
  },

  logout: () => {
    signOut(auth).catch(() => {});
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(USER_NAME_KEY);
    localStorage.removeItem(USER_ROLE_KEY);
    notifyAuthStateChanged();
  },

  isAuthenticated: () => {
    return !!localStorage.getItem(TOKEN_KEY);
  },

  getUser: () => {
    const token = localStorage.getItem(TOKEN_KEY);
    const email = localStorage.getItem(USER_KEY);
    const name = localStorage.getItem(USER_NAME_KEY);
    const role = localStorage.getItem(USER_ROLE_KEY);

    if (!token || !email) {
      return null;
    }

    // Update device activity
    const deviceId = localStorage.getItem(DEVICE_ID_KEY);
    if (deviceId && email) {
      updateDeviceActivity(email, deviceId).catch(() => {});
    }

    return {
      email,
      displayName: name || "School User",
      role: role || "Staff",
    };
  },

  getValidatedUser: async () => {
    const token = localStorage.getItem(TOKEN_KEY);
    const email = localStorage.getItem(USER_KEY);
    const deviceId = localStorage.getItem(DEVICE_ID_KEY);

    if (!token || !email || !deviceId) {
      return null;
    }

    // Sessions from before server sign-in (or signed out of Firebase) must log in again.
    await auth.authStateReady();
    if (auth.currentUser == null) {
      authService.logout();
      return null;
    }

    const session = await getDeviceSession(email, deviceId);

    // If the device was removed or blocked from another device, force logout immediately.
    if (!session || session.isBlocked) {
      authService.logout();
      return null;
    }

    await updateDeviceActivity(email, deviceId, session.id);

    const name = session.userName || localStorage.getItem(USER_NAME_KEY) || "School User";
    const role = session.userRole || localStorage.getItem(USER_ROLE_KEY) || "Staff";
    localStorage.setItem(USER_NAME_KEY, name);
    localStorage.setItem(USER_ROLE_KEY, role);

    return {
      email,
      displayName: name,
      role,
    };
  },

  enrollUser: async (email: string, name: string, role: string, adminPin?: string) => {
    if (role.toLowerCase() === "admin") {
      if (!adminPin?.trim()) throw new Error("Invalid Admin PIN");
      // Checked on the server (ADMIN_ENROLL_PIN secret), with a wrong-PIN limit.
      const verify = httpsCallable<{ pin: string }, { ok: boolean }>(cloudFunctions, "verifyAdminPin");
      await verify({ pin: adminPin.trim() });
    }

    const lowercaseEmail = email.toLowerCase();
    const deviceId = getOrCreateDeviceId();

    await updateDeviceIdentity(lowercaseEmail, deviceId, {
      userName: name,
      userRole: role,
    });

    localStorage.setItem(USER_NAME_KEY, name);
    localStorage.setItem(USER_ROLE_KEY, role);
    notifyAuthStateChanged();

    return { email: lowercaseEmail, name, role, deviceId };
  },

  getDeviceId: () => {
    return getOrCreateDeviceId();
  },

  onAuthStateChange: (callback: () => void) => {
    window.addEventListener(AUTH_STATE_EVENT, callback);
    return () => window.removeEventListener(AUTH_STATE_EVENT, callback);
  },
};
