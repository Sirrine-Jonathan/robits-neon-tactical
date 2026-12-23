// src/App.tsx
import React, { useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { Toaster } from "sonner";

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
          {/* Classic is unlinked on purpose: reachable only by knowing the path. */}
          <Route path="/classic" element={<ClassicGame />} />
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

// Main App Entry
export default function RootApp() {
  useEffect(() => { registerWebMCP(); }, []);

  return (
    <AuthProvider>
      <Toaster position="top-center" theme="dark" />
      <Router>
        <AnalyticsPageViews />
        <AppRoutesContent />
        <AnalyticsConsentBanner />
      </Router>
    </AuthProvider>
  );
}
