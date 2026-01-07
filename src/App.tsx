// src/App.tsx
import React, { useEffect, useState } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  useLocation,
} from "react-router-dom";
import { Toaster } from "sonner";

// --- Auth Components ---
import RegisterForm from "./components/Auth/RegisterForm";
import LoginForm from "./components/Auth/LoginForm";
import ForgotPasswordForm from "./components/Auth/ForgotPasswordForm";
import ResetPasswordForm from "./components/Auth/ResetPasswordForm";
import VerifyEmailPage from "./components/Auth/VerifyEmailPage";
import ProtectedRoute from "./components/ProtectedRoute";
import GameManager from "./components/GameManager";

// --- Context ---
import { AuthProvider, useAuth } from "./contexts/AuthContext";

// --- Game Components ---
import GameArena from "./components/GameArena";
import AboutPage from "./components/AboutPage";
import Lobby from "./components/Lobby";
import GameRoom from "./components/GameRoom";
import ProfilePage from "./components/ProfilePage";

// --- Root Router Component ---
const AppRoutesContent: React.FC = () => {
  const { isLoading, isAuthenticated } = useAuth();

  return (
    <div
      data-neural-link={isLoading ? "loading" : "ready"}
      className="min-h-screen flex flex-col"
    >
      {isLoading ? (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white font-rajdhani uppercase tracking-widest animate-pulse">
          Initializing Neural Link...
        </div>
      ) : (
        <Routes>
          {/* Public Authentication Routes */}
          <Route path="/register" element={<RegisterForm />} />
          <Route path="/login" element={<LoginForm />} />
          <Route path="/forgot-password" element={<ForgotPasswordForm />} />
          <Route path="/reset-password" element={<ResetPasswordForm />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />

          {/* Public Info Routes */}
          <Route path="/about" element={<AboutPage />} />
          <Route path="/arcade" element={<GameArena />} />

          {/* Protected Game Routes */}
          <Route element={<ProtectedRoute />}>
            <Route path="/lobby" element={<Lobby />} />
            <Route path="/game/:gameId" element={<GameRoom />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/profile/:username" element={<ProfilePage />} />
          </Route>

          {/* Root Route */}
          <Route
            path="/"
            element={<GameManager isAuthenticated={isAuthenticated} />}
          />
        </Routes>
      )}
    </div>
  );
};

// Main App Entry
export default function RootApp() {
  return (
    <AuthProvider>
      <Toaster position="top-center" theme="dark" />
      <Router>
        <AppRoutesContent />
      </Router>
    </AuthProvider>
  );
}
