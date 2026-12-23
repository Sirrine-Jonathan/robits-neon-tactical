// src/contexts/AuthContext.tsx
import React, { createContext, useState, useContext, useEffect, ReactNode, useMemo } from 'react';
import { getAuthToken, removeAuthToken, setAuthToken as setTokenInStorage, syncUserWithBackend, logoutUser } from '../services/authService';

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

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUserState] = useState<User | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true); // Initially loading

  // Function to set user state and token
  const login = (token: string, userData: User) => {
    setTokenInStorage(token); // Save token to localStorage
    setTokenState(token);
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
    setUserState(userInfo);
  };

  // Effect to check for existing token on app load
  useEffect(() => {
    const initAuth = async () => {
      const storedToken = getAuthToken();
      if (storedToken) {
        try {
          // Verify token and fetch full user profile from backend
          const data = await syncUserWithBackend(storedToken);
          if (data && data.user) {
            setTokenState(storedToken);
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