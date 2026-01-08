// src/contexts/AuthContext.tsx
import React, { createContext, useState, useContext, useEffect, ReactNode, useMemo } from 'react';
import { getUserInfo, getAuthToken, removeAuthToken, setAuthToken as setTokenInStorage } from '../services/authService';
import { AUTH_TOKEN_STORAGE_KEY, API_BASE_URL } from '../../constants';

interface User {
  userId: string;
  username: string;
  email: string;
  isPremiumUser: boolean;
  // Add other user properties as needed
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
    const storedToken = getAuthToken();
    if (storedToken) {
      setTokenState(storedToken);
      try {
        // getUserInfo decodes the JWT payload. Assumes JWT structure and validity.
        // If token is invalid/expired, getUserInfo should ideally return null or throw.
        const decodedUser = getUserInfo(); 
        if (decodedUser) {
          setUserState(decodedUser);
        } else {
          console.warn("Stored token is invalid or expired.");
          logout(); // Clear invalid token and user state
        }
      } catch (e) {
        console.error("Failed to decode JWT or retrieve user info:", e);
        logout(); // Clear invalid token on error
      }
    }
    // Ensure loading is set to false once initial check is complete, regardless of outcome
    setIsLoading(false); 
  }, []); // Empty dependency array means this runs once on mount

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
