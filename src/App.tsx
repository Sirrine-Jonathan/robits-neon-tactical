// src/App.tsx
import React, { useEffect, useState } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { Toaster } from "sonner";
import { Info, X } from "lucide-react"; // Import Info and X icons

// --- Auth Components ---
import RegisterForm from "./components/Auth/RegisterForm";
import LoginForm from "./components/Auth/LoginForm";
import ForgotPasswordForm from './components/Auth/ForgotPasswordForm';
import ResetPasswordForm from './components/Auth/ResetPasswordForm';
import ProtectedRoute from "./components/ProtectedRoute";
import GameManager from "./components/GameManager";

// --- Context ---
import { AuthProvider, useAuth } from "./contexts/AuthContext";

// --- Game Components ---
import GameArena from "./components/GameArena";
import ClassicGame from "./components/classic/ClassicGame";
import AboutPage from "./components/AboutPage";
import DevelopersPage from "./components/DevelopersPage";
import { TermsPage, PrivacyPage, RefundsPage, LegalFooter } from "./components/LegalPages";
import { registerWebMCP } from "./services/webmcp";
import Lobby from "./components/Lobby";
import GameRoom from "./components/GameRoom";
import ProfilePage from "./components/ProfilePage";
import UnlockPage from "./components/UnlockPage";
import { isAccountLocked } from "./services/accountUnlock";
import { useRolloutFeature } from "./services/rollout";
import { Navigate, Outlet } from "react-router-dom";
import BotProfilePage from "./components/BotProfilePage";
import ChallengePage from "./components/ChallengePage";
import PWAInfoModal from "./components/PWAInfoModal"; // Import the new PWAInfoModal
import ProtectedAdminRoute from "./components/Admin/ProtectedAdminRoute";
import { AnalyticsConsentBanner } from "./components/AnalyticsConsent";
import { trackPageView } from "./analytics";
import { useLocation } from "react-router-dom";
import AdminDashboard from "./components/Admin/AdminDashboard";

// Multiplayer routes require the one-time unlock when the gate is on;
// arcade/tutorial stay free and /unlock explains + sells the unlock.
const UnlockedRoute: React.FC = () => {
  const { user } = useAuth();
  if (!useRolloutFeature("multiplayer")) return <Navigate to="/" replace />;
  return isAccountLocked(user) ? <Navigate to="/unlock" replace /> : <Outlet />;
};

// Consent-gated page views; route templates only, never raw ids.
const AnalyticsPageViews: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => { trackPageView(pathname); }, [pathname]);
  return null;
};

// --- Root Router Component ---
const AppRoutesContent: React.FC = () => {
  const { isLoading, isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  // Game views are exactly 100dvh including the compact legal
  // footer: main flexes to the remaining space, so the footer is
  // reachable and never forces page scroll.
  const isGameView = pathname === "/arcade" || pathname.startsWith("/game/");

  return (
    <div
      data-neural-link={isLoading ? "loading" : "ready"}
      className={isGameView ? "h-[100dvh] max-h-[100dvh] w-full max-w-full overflow-hidden flex flex-col" : "min-h-[100dvh] w-full max-w-full overflow-x-clip flex flex-col"}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-[10001] focus:bg-cyan-500 focus:text-slate-950 focus:font-bold focus:px-4 focus:py-2"
      >
        Skip to main content
      </a>
      <main id="main-content" className="flex min-h-0 flex-col flex-grow">
      {isLoading ? (
        <div className="flex-1 min-h-0 flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white font-rajdhani uppercase tracking-widest animate-pulse">
          Initializing Neural Link...
        </div>
      ) : (
        <Routes>
          {/* Public Authentication Routes */}
          <Route path="/register" element={<RegisterForm />} />
          <Route path="/login" element={<LoginForm />} />
          <Route path="/forgot-password" element={<ForgotPasswordForm />} />
          <Route path="/reset-password" element={<ResetPasswordForm />} />

          {/* Public Info Routes */}
          <Route path="/about" element={<AboutPage />} />
          <Route path="/developers" element={<DevelopersPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/refunds" element={<RefundsPage />} />
          <Route path="/arcade" element={<GameArena />} />
          <Route path="/tutorial" element={<Navigate to="/arcade?tutorial=0&forceNew=true" replace />} />
          <Route path="/bots/:name" element={<BotProfilePage />} />
          <Route path="/challenge/:challengeId" element={<ChallengePage />} />

          {/* Protected Game Routes */}
          <Route element={<ProtectedRoute />}>
            <Route path="/unlock" element={<UnlockPage />} />
            <Route element={<UnlockedRoute />}>
              <Route path="/lobby" element={<Lobby />} />
              <Route path="/game/:gameId" element={<GameRoom />} />
            </Route>
            <Route path="/classic" element={<ClassicGame />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/profile/:username" element={<ProfilePage />} />
          </Route>

          {/* Admin Routes */}
          <Route element={<ProtectedAdminRoute />}>
            <Route path="/admin/*" element={<AdminDashboard />} />
          </Route>

          {/* Root Route */}
          <Route
            path="/"
            element={<GameManager isAuthenticated={isAuthenticated} />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
      </main>
      <LegalFooter compact={isGameView} />
    </div>
  );
};

// The fixed install banner would cover game controls, so it never
// renders on full-height game views.
const InstallBannerGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  if (pathname === "/arcade" || pathname.startsWith("/game/")) return null;
  return <>{children}</>;
};

// Main App Entry
export default function RootApp() {
  const [deferredPrompt, setDeferredPrompt] = useState<Event | null>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [showPWAInfoModal, setShowPWAInfoModal] = useState(false); // New state for info modal

  useEffect(() => { registerWebMCP(); }, []);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      
      const dismissedUntil = localStorage.getItem('pwa_install_dismissed_until');
      if (!dismissedUntil || Date.now() > parseInt(dismissedUntil)) {
        setShowInstallBanner(true);
      }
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
    // Dismiss for 7 days
    const nextWeek = Date.now() + 7 * 24 * 60 * 60 * 1000;
    localStorage.setItem('pwa_install_dismissed_until', nextWeek.toString());
  };

  return (
    <AuthProvider>
      <Toaster position="top-center" theme="dark" />
      <Router>
        <InstallBannerGate>{showInstallBanner && (
          <div className="fixed inset-x-0 top-0 p-2 bg-slate-900 border-b border-cyan-500/30 text-slate-300 flex items-center justify-between w-full max-w-full z-50 shadow-[0_0_20px_rgba(6,182,212,0.2)]">
            <span className="hidden sm:inline text-cyan-400 font-bold uppercase tracking-wider pl-4">Install Robits PWA</span>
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
                title="PWA Info"
              >
                <Info size={20} />
              </button>
              <button
                onClick={handleDismissInstallBanner}
                className="p-2 rounded-full bg-slate-800/50 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors ml-2"
                aria-label="Dismiss"
              >
                <X size={20} />
              </button>
            </div>
          </div>
        )}</InstallBannerGate>
        <AnalyticsPageViews />
        <AppRoutesContent />
        <AnalyticsConsentBanner />
        <PWAInfoModal isOpen={showPWAInfoModal} onClose={() => setShowPWAInfoModal(false)} />
      </Router>
    </AuthProvider>
  );
}
