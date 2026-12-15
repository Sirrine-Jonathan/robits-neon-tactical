// src/components/Auth/RegisterForm.tsx
import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { registerUser } from '../../services/authService';
import { useAuth } from '../../contexts/AuthContext';
import { Home, UserPlus, Eye, EyeOff } from 'lucide-react';
import { pushToDataLayer } from '../../utils/gtm';
import { safeReturnPath } from '../../utils/returnTo';

interface RegisterFormProps {
  onRegisterSuccess?: () => void;
}

const RegisterForm: React.FC<RegisterFormProps> = ({ onRegisterSuccess }) => {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const navigate = useNavigate(); // Hook for navigation
  const location = useLocation();
  const returnTo = safeReturnPath(location.state, location.search);
  const { login } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

      try {
      const response = await registerUser({ username, email, password });
      
      if (response.verificationRequired) {
          // Show verification message
          setError(null);
          alert("Registration successful! Please check your email to verify your account before logging in.");
          navigate('/login', { state: location.state });
          return;
      }

      if (response.token && response.user) {
          login(response.token, response.user);

          pushToDataLayer({
            event: 'registration_success',
            method: 'email'
          });

          if (onRegisterSuccess) {
            onRegisterSuccess();
          } else {
            // Redirect to lobby
            navigate(returnTo, { replace: true });
          }
      }
    } catch (err: any) {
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
          <div className="mt-1 relative">
            <input
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              aria-describedby={error ? "auth-error" : undefined}
              aria-invalid={!!error}
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8} // Enforce minimum length
              className="block w-full p-2 pr-10 border border-slate-700 rounded-md bg-slate-800 text-slate-100 focus:outline-none focus:ring-cyan-500 focus:border-cyan-500 sm:text-sm"
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-cyan-400 transition-colors"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        {error && <p id="auth-error" role="alert" className="text-red-400 text-sm text-center">{error}</p>}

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