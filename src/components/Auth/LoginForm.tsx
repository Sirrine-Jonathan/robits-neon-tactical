// src/components/Auth/LoginForm.tsx
import React, { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { loginUser } from "../../services/authService";
import { useAuth } from "../../contexts/AuthContext";
import { Home, LogIn, Eye, EyeOff } from "lucide-react";
import { pushToDataLayer } from "../../utils/gtm";
import { safeReturnPath } from "../../utils/returnTo";

interface LoginFormProps {
  onLoginSuccess?: () => void; // Callback for successful login
}

const LoginForm: React.FC<LoginFormProps> = ({ onLoginSuccess }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = safeReturnPath(location.state, location.search);
  // FIX: Use the useAuth hook to access context functions and state
  const { login } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const response = await loginUser({ email, password });

      // Use the login function from context to update both token and user state
      login(response.token, response.user);
      
      pushToDataLayer({
        event: 'login_success',
        method: 'email'
      });

      if (onLoginSuccess) {
        onLoginSuccess();
      } else {
        // Back to wherever they were headed (e.g. an invite link
        // to /game/<id>), else the lobby.
        navigate(returnTo, { replace: true });
      }
    } catch (err: any) {
      setError(err.message || "Login failed. Please check your credentials.");
      pushToDataLayer({
        event: 'auth_error',
        error_type: 'login_failed',
        error_message: err.message || 'unknown'
      });
      // Ensure token and user are cleared if login fails after a previous valid session
      // This might be implicitly handled by AuthContext's logout on token expiry,
      // but explicit clear on failed login attempt can be safer if needed.
      // removeAuthToken(); // Consider if explicit logout needed here
      // setUser(null);     // Consider if explicit setUser(null) needed here
    } finally {
      setIsLoading(false);
    }
  };

  const buttonClasses =
    "mb-6 w-full group relative flex items-center justify-center gap-3 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-bold py-2 px-10 rounded-sm transition-all duration-300 transform hover:scale-105 active:scale-95";

  return (
    <div className="max-w-sm mx-auto mt-10 p-6 border border-slate-800 rounded-lg shadow-xl bg-slate-900/30 backdrop-blur-sm">
      <h2 className="text-2xl font-bold text-center mb-6 text-cyan-400 font-orbitron">
        Log in to play multiplayer
      </h2>
      <button onClick={() => navigate("/")} className={buttonClasses}>
        <Home size={18} />
        Back Home
      </button>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="email"
            className="block text-sm font-medium text-slate-300"
          >
            Email Address
          </label>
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
          <label
            htmlFor="password"
            className="block text-sm font-medium text-slate-300"
          >
            Password
          </label>
          <div className="mt-1 relative">
            <input
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              aria-describedby={error ? "auth-error" : undefined}
              aria-invalid={!!error}
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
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
          className={`${buttonClasses} neon-glow-cyan`}
        >
          {isLoading ? (
            "Logging In..."
          ) : (
            <>
              <LogIn size={18} />
              Log In
            </>
          )}
        </button>
      </form>
      <div className="mt-2 text-center text-sm">
        <button onClick={() => navigate("/forgot-password")} className="text-cyan-400 hover:underline">
          Forgot password?
        </button>
      </div>
      <div className="mt-2 text-center text-sm text-slate-400">
        Don't have an account?{" "}
        <button
          onClick={() => navigate("/register", { state: location.state })}
          className="text-cyan-400 hover:underline"
        >
          Sign Up
        </button>
      </div>
    </div>
  );
};

export default LoginForm;
