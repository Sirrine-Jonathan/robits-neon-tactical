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
import GameManager from "./components/GameManager"; // Import the GameManager component

// --- Context ---
import { AuthProvider, useAuth } from "./contexts/AuthContext";

// --- Game Components ---
import GameArena from "./components/GameArena"; // Import the GameArena component
import AboutPage from "./components/AboutPage"; // Import the AboutPage component
import Lobby from "./components/Lobby"; // Import the Lobby component
import GameRoom from "./components/GameRoom"; // Import the GameRoom component
import ProfilePage from "./components/ProfilePage"; // Import the ProfilePage component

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
        
        {/* Public Info Routes */}
        <Route path="/about" element={<AboutPage />} />
        <Route path="/arcade" element={<GameArena />} />

        {/* Protected Game Routes */}
        <Route element={<ProtectedRoute />}>
          {" "}
          {/* This element will render Outlet if authenticated */}
          <Route path="/lobby" element={<Lobby />} />
          <Route path="/game/:gameId" element={<GameRoom />} />
          <Route path="/profile" element={<ProfilePage />} />
          {/* Add other protected routes here */}
        </Route>

        {/* Root Route Handling - Render GameManager for the root path */}
        <Route
          path="/"
          element={<GameManager isAuthenticated={isAuthenticated} />}
        />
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
