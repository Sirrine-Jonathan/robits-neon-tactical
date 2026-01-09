// src/App.tsx
import React, { useEffect, useState } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
} from "react-router-dom";
import { Toaster } from "sonner";

// --- Auth Components ---
import RegisterForm from "./components/Auth/RegisterForm";
import LoginForm from "./components/Auth/LoginForm";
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
  const [deferredPrompt, setDeferredPrompt] = useState<Event | null>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowInstallBanner(true);
      console.log('beforeinstallprompt event fired!');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) {
      return;
    }

    const promptEvent = deferredPrompt as any; // Cast to any to access prompt()
    promptEvent.prompt();

    const { outcome } = await promptEvent.userChoice;
    console.log(`User response to the install prompt: ${outcome}`);

    if (outcome === 'accepted') {
      console.log('User accepted the PWA install prompt');
    } else {
      console.log('User dismissed the PWA install prompt');
    }

    setDeferredPrompt(null);
    setShowInstallBanner(false);
  };

  const handleDismissInstallBanner = () => {
    setShowInstallBanner(false);
    setDeferredPrompt(null); // Allow it to be re-triggered if conditions met again
  };


  return (
    <AuthProvider>
      <Toaster position="top-center" theme="dark" />
      <Router>
        {showInstallBanner && (
          <div className="p-2 bg-blue-600 text-white flex flex-col sm:flex-row items-center sm:justify-between z-50 relative">
            <span className="text-sm sm:text-base text-center sm:text-left">Install Robits for a better experience!</span>
            <div className="flex flex-col sm:flex-row mt-2 sm:mt-0 gap-2 w-full sm:w-auto">
              <button
                onClick={handleInstallClick}
                className="w-full sm:w-auto px-3 py-1 rounded bg-white text-blue-600 font-bold"
              >
                Install
              </button>
              <button
                onClick={handleDismissInstallBanner}
                className="w-full sm:w-auto px-3 py-1 rounded bg-transparent border border-white text-white"
              >
                No Thanks
              </button>
            </div>
          </div>
        )}
        <AppRoutesContent />
      </Router>
    </AuthProvider>
  );
}
