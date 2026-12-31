// src/contexts/AuthContext.tsx
import React, { createContext, useState, useContext, useEffect, ReactNode, useMemo } from 'react';
import { getAuthToken, removeAuthToken, setAuthToken as setTokenInStorage, syncUserWithBackend, logoutUser } from '../services/authService';
import { syncLocalAppearanceFromDb } from '../profile/presetStorage';
import { isPortalLocation } from '../portalMode';

interface User {
  userId: string;
  username: string;
  email: string;
  isPremiumUser: boolean;
  /** One-time account unlock (multiplayer/friends/customization). */
  accountUnlocked?: boolean;
  unlockGateEnabled?: boolean;
  /**
   * Newest What's new entry dismissed on production; null for
   * accounts that predate the feature (see src/changelog.ts).
   */
  lastSeenChangelogVersion?: number | null;
  /** Deployed changelog version reported by auth-sync. */
  changelogVersion?: number;
  /** Robot appearance from the database (source of truth signed in). */
  patternPreset?: string | null;
  robotShape?: string | null;
  patternScale?: number | null;
  patternBg?: string | null;
  patternFg?: string | null;
  /** False on pre-migration DBs: device-local appearance stands. */
  appearanceAvailable?: boolean;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean; // To indicate initial auth state check
  login: (token: string, userData: User) => void;
  logout: () => void;
  setUser: (userInfo: User | null) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** DB appearance overwrites the localStorage cache on sign-in /
 * session restore, so signed-in play (arcade included) and later
 * signed-out play on this device show the database robot. */
function syncAppearanceCache(userData: User | null) {
  if (!userData || userData.appearanceAvailable === false) return;
  if (!("patternPreset" in userData) && !("robotShape" in userData)) return;
  syncLocalAppearanceFromDb(userData.username, userData, true);
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUserState] = useState<User | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  // Portal embeds play as guests: never sync an existing login.
  const [isLoading, setIsLoading] = useState(() => !isPortalLocation());

  // Function to set user state and token
  const login = (token: string, userData: User) => {
    setTokenInStorage(token); // Save token to localStorage
    setTokenState(token);
    syncAppearanceCache(userData);
    setUserState(userData);
  };

  // Function to clear user state and token
  const logout = () => {
    logoutUser(); // Call service to sign out from Neon
    removeAuthToken(); // Remove token from localStorage
    setTokenState(null);
    setUserState(null);
  };

  // Function to explicitly set user info (used by login form after successful API call)
  const setUser = (userInfo: User | null) => {
    syncAppearanceCache(userInfo);
    setUserState(userInfo);
  };

  // Effect to check for existing token on app load
  useEffect(() => {
    if (isPortalLocation()) { setIsLoading(false); return; }
    const initAuth = async () => {
      const storedToken = getAuthToken();
      if (storedToken) {
        try {
          // Verify token and fetch full user profile from backend
          const data = await syncUserWithBackend(storedToken);
          if (data && data.user) {
            setTokenState(storedToken);
            syncAppearanceCache(data.user);
            setUserState(data.user);
          } else {
            console.warn("User sync failed or invalid response.");
            logout();
          }
        } catch (e: any) {
          if (e.message === "UNAUTHORIZED") {
              console.log("Session expired. Logging out.");
          } else {
              console.error("Failed to sync user session:", e);
          }
          logout(); 
        }
      }
      setIsLoading(false);
    };

    initAuth();
  }, []); 

  const isAuthenticated = useMemo(() => !!user && !!token, [user, token]);

  return (
    <AuthContext.Provider value={{ user, token, isAuthenticated, isLoading, login, logout, setUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
/** Auth if a provider is present, else null (leaf components and
 * unit tests render without one; treat as signed out). */
export const useAuthOptional = (): AuthContextType | null =>
  useContext(AuthContext) ?? null;
