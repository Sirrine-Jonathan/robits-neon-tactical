// src/components/Auth/RegisterForm.tsx
import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { registerUser } from '../../services/authService';
import { useAuth } from '../../contexts/AuthContext';
import { Home, UserPlus } from 'lucide-react';
import PasswordInput from '../common/PasswordInput';
import { pushToDataLayer } from '../../utils/gtm';
import { safeReturnPath } from '../../utils/returnTo';
import { accountUnlockGateEnabled, capturePendingInvite, redeemPendingInvite } from '../../services/accountUnlock';
import { INVITE_ONLY_UNLOCK_COPY, UNLOCK_COPY, shouldShowPaidUnlockCopy } from '../../accountUnlock';
import { useRolloutFeature } from '../../services/rollout';
import { track } from '../../analytics';

interface RegisterFormProps {
  onRegisterSuccess?: () => void;
}

const RegisterForm: React.FC<RegisterFormProps> = ({ onRegisterSuccess }) => {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const navigate = useNavigate(); // Hook for navigation
  const location = useLocation();
  const returnTo = safeReturnPath(location.state, location.search);
  const { login } = useAuth();
  const inviteCode = capturePendingInvite(location.search);
  const paidUnlockOpen = useRolloutFeature('paidUnlock');
  const showPaidUnlockCopy = shouldShowPaidUnlockCopy({
    gateEnabled: accountUnlockGateEnabled(),
    paidUnlockOpen,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);
    track('register_started', { method: 'email', has_invite: !!inviteCode });

      try {
      const response = await registerUser({ username, email, password });
      
      if (response.verificationRequired) {
          track('register_completed', { method: 'email', verification_required: true });
          // Show verification message
          setError(null);
          alert("Registration successful! Please check your email to verify your account before logging in.");
          navigate('/login', { state: location.state });
          return;
      }

      if (response.token && response.user) {
          // Friend invite links auto-apply: redeem before routing so an
          // invited friend never hits the unlock screen mid-join.
          const redeemed = await redeemPendingInvite();
          login(response.token, redeemed ? { ...response.user, accountUnlocked: true } : response.user);

          pushToDataLayer({
            event: 'registration_success',
            method: 'email'
          });
          track('register_completed', { method: 'email', invite_redeemed: redeemed });

          if (onRegisterSuccess) {
            onRegisterSuccess();
          } else {
            // Redirect to lobby
            navigate(returnTo, { replace: true });
          }
      }
    } catch (err: any) {
      track('register_failed', { method: 'email' });
      setError(err.message || 'Registration failed. Please try again.');
      pushToDataLayer({
        event: 'auth_error',
        error_type: 'registration_failed',
        error_message: err.message || 'unknown'
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-sm mx-auto mt-10 p-6 border border-slate-800 rounded-lg shadow-xl bg-slate-900/30 backdrop-blur-sm">
      <h2 className="text-2xl font-bold text-center mb-6 text-cyan-400 font-orbitron">Create Account</h2>
      {inviteCode ? (
        <p role="status" className="mb-4 text-center text-sm text-cyan-300">
          Friend invite applied: this account unlocks multiplayer, friends, and customization at no charge.
        </p>
      ) : accountUnlockGateEnabled() ? (
        <p className="mb-4 text-center text-sm text-slate-300">{showPaidUnlockCopy ? UNLOCK_COPY.body : INVITE_ONLY_UNLOCK_COPY.body}</p>
      ) : null}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="username" className="block text-sm font-medium text-slate-300">Username</label>
          <input
            type="text"
            id="username"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            className="mt-1 block w-full p-2 border border-slate-700 rounded-md bg-slate-800 text-slate-100 focus:outline-none focus:ring-cyan-500 focus:border-cyan-500 sm:text-sm"
          />
        </div>
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-300">Email Address</label>
          <input
            type="email"
            autoComplete="email"
            id="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="mt-1 block w-full p-2 border border-slate-700 rounded-md bg-slate-800 text-slate-100 focus:outline-none focus:ring-cyan-500 focus:border-cyan-500 sm:text-sm"
          />
        </div>
        <div>
          <label htmlFor="password" className="block text-sm font-medium text-slate-300">Password</label>
          <div className="mt-1">
            <PasswordInput
              autoComplete="new-password"
              aria-describedby={error ? "auth-error" : undefined}
              aria-invalid={!!error}
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8} // Enforce minimum length
              className="block w-full p-2 border border-slate-700 rounded-md bg-slate-800 text-slate-100 focus:outline-none focus:ring-cyan-500 focus:border-cyan-500 sm:text-sm"
            />
          </div>
        </div>

        {error && <p id="auth-error" role="alert" className="text-red-400 text-sm text-center">{error}</p>}
        <p className="text-sm text-slate-400 text-center">
          By creating an account you agree to the{' '}
          <Link to="/terms" className="text-cyan-400 underline underline-offset-4">Terms of Service</Link>{' '}
          and <Link to="/privacy" className="text-cyan-400 underline underline-offset-4">Privacy Policy</Link>.
          You must be at least 13 years old.
        </p>

        <button
          type="submit"
          disabled={isLoading}
          className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-bold text-slate-950 bg-cyan-500 hover:bg-cyan-400 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-cyan-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLoading ? 'Creating Account...' : 'Sign Up'}
        </button>
      </form>
      <div className="mt-4 text-center text-sm text-slate-400">
        Already have an account?{' '}
        <button onClick={() => navigate('/login', { state: location.state })} className="text-cyan-400 hover:underline">
          Log In
        </button>
      </div>
    </div>
  );
};

export default RegisterForm;