// src/App.tsx
import React from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  Outlet,
} from "react-router-dom";

// --- Auth Components ---
import RegisterForm from "./components/Auth/RegisterForm";
import LoginForm from "./components/Auth/LoginForm";
import ForgotPasswordForm from "./components/Auth/ForgotPasswordForm";
import ResetPasswordForm from "./components/Auth/ResetPasswordForm";
import VerifyEmailPage from "./components/Auth/VerifyEmailPage";
import ProtectedRoute from "./components/ProtectedRoute"; // Import the ProtectedRoute component
import Main from "./components/MainMenu";

// --- Context ---
import { AuthProvider, useAuth } from "./contexts/AuthContext";

// --- Game Components ---
// NOTE: Ensure this path is correct for your game's main component.
const GameArena: React.FC = () => {
  // This component renders your game UI.
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white p-4">
      <h1 className="text-4xl font-orbitron text-cyan-400 mb-4">
        ROBITS ARENA
      </h1>
      <p className="text-xl text-slate-300 mb-8">
        Your game dashboard or arena view goes here.
      </p>
      <div className="w-full max-w-7xl h-[60vh] bg-slate-900/30 border border-slate-800 rounded-lg shadow-xl backdrop-blur-sm flex items-center justify-center">
        <p className="text-slate-500">Game Arena Content Area</p>
      </div>
    </div>
  );
};

// --- Root Router Component ---
// This component sets up all the routes and uses AuthProvider for global auth state.
const AppRoutes: React.FC = () => {
  const { isLoading, isAuthenticated } = useAuth(); // Access auth state

  // While auth state is loading, show a loading screen to prevent flickering/redirects
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white">
        Loading application and authentication state...
      </div>
    );
  }

  return (
    <Router>
      <Routes>
        {/* Public Authentication Routes */}
        <Route path="/register" element={<RegisterForm />} />
        <Route path="/login" element={<LoginForm />} />
        <Route path="/forgot-password" element={<ForgotPasswordForm />} />
        <Route path="/reset-password" element={<ResetPasswordForm />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />

        {/* Protected Game Routes */}
        <Route element={<ProtectedRoute />}>
          {" "}
          {/* This element will render Outlet if authenticated */}
          <Route path="/arena" element={<GameArena />} />
          {/* Add other protected routes here */}
        </Route>

        {/* Root Route Handling */}
        <Route path="/" element={<Main isAuthenticated={isAuthenticated} />} />
      </Routes>
    </Router>
  );
};

// --- Main App Entry Point ---
// This component wraps AppRoutes with AuthProvider to make auth state available globally.
export default function RootApp() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}

// Note on Favicon:
// To resolve the favicon.ico 404 error, please ensure a favicon.ico file exists
// in your project's 'public' directory (e.g., public/favicon.ico).
// Vite automatically serves files from the 'public' folder at the root path.
// So, it should be accessible as /favicon.ico, not /public/favicon.ico.
