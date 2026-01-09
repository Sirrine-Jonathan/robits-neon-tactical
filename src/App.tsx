// src/App.tsx
import React, { useEffect, useState } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
} from "react-router-dom";
import { Toaster } from "sonner";
import { Info } from "lucide-react"; // Import Info icon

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
import PWAInfoModal from "./components/PWAInfoModal"; // Import the new PWAInfoModal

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
  const [showPWAInfoModal, setShowPWAInfoModal] = useState(false); // New state for info modal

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

  // Removed handleDismissInstallBanner as it's no longer needed with simplified UI
  // Instead, the banner disappears after user interaction with the native prompt

  return (
    <AuthProvider>
      <Toaster position="top-center" theme="dark" />
      <Router>
        {showInstallBanner && (
          <div className="p-2 bg-slate-900 border-b border-cyan-500/30 text-slate-300 flex items-center justify-center sm:justify-between w-full z-50 shadow-[0_0_20px_rgba(6,182,212,0.2)]">
            <span className="hidden sm:inline text-cyan-400 font-bold uppercase tracking-wider">Install Robits PWA</span>
            <div className="flex items-center gap-2">
              <button
                onClick={handleInstallClick}
                className="px-4 py-2 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-bold transition-all transform hover:scale-105 active:scale-95 neon-glow-cyan text-xs sm:text-sm"
              >
                INSTALL
              </button>
              <button
                onClick={() => setShowPWAInfoModal(true)}
                className="p-2 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
              >
                <Info size={20} />
              </button>
            </div>
          </div>
        )}
        <AppRoutesContent />
        <PWAInfoModal isOpen={showPWAInfoModal} onClose={() => setShowPWAInfoModal(false)} />
      </Router>
    </AuthProvider>
  );
}
