import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { authService } from "@/lib/authService";

interface User {
  email: string;
  displayName: string;
  role?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    const bootstrapAuth = async () => {
      try {
        const validatedUser = await authService.getValidatedUser();
        if (!isMounted) return;
        setUser(validatedUser);
      } catch {
        if (!isMounted) return;
        setUser(null);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    bootstrapAuth();

    const unsubscribeAuthEvents = authService.onAuthStateChange(async () => {
      if (!isMounted) return;
      try {
        const validatedUser = await authService.getValidatedUser();
        if (!isMounted) return;
        setUser(validatedUser);
      } catch {
        if (!isMounted) return;
        setUser(null);
      }
    });

    // Poll session status so blocked/removed devices are logged out automatically.
    const intervalId = window.setInterval(async () => {
      if (!isMounted) return;
      try {
        const validatedUser = await authService.getValidatedUser();
        if (!isMounted) return;
        setUser(validatedUser);
      } catch {
        if (!isMounted) return;
        setUser(null);
      }
    }, 5000);

    return () => {
      isMounted = false;
      unsubscribeAuthEvents();
      window.clearInterval(intervalId);
    };
  }, []);

  const value: AuthContextType = {
    user,
    loading,
    isAuthenticated: !!user,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
