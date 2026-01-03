// src/components/Auth/LoginForm.tsx
import React, { useState, useContext } from "react";
import { useNavigate } from "react-router-dom";
import {
  loginUser,
  setAuthToken,
  getUserInfo,
} from "../../services/authService";
// FIX: Import the useAuth hook instead of AuthContext directly
import { useAuth } from "../../contexts/AuthContext";

interface LoginFormProps {
  onLoginSuccess?: () => void; // Callback for successful login
}

const LoginForm: React.FC<LoginFormProps> = ({ onLoginSuccess }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const navigate = useNavigate();
  // FIX: Use the useAuth hook to access context functions and state
  const { setUser } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const response = await loginUser({ email, password });

      setAuthToken(response.token); // Store the token
      // Ensure setUser receives a valid User object, or null if login fails.
      // getUserInfo() decodes the token, so it's called here to get user data.
      setUser(getUserInfo()); // Update global auth state with user info

      if (onLoginSuccess) {
        onLoginSuccess();
      } else {
        // Redirect to the main game area or dashboard
        navigate("/arena", { replace: true }); // Use replace to avoid going back to login
      }
    } catch (err: any) {
      setError(err.message || "Login failed. Please check your credentials.");
      // Ensure token and user are cleared if login fails after a previous valid session
      // This might be implicitly handled by AuthContext's logout on token expiry,
      // but explicit clear on failed login attempt can be safer if needed.
      // removeAuthToken(); // Consider if explicit logout needed here
      // setUser(null);     // Consider if explicit setUser(null) needed here
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-sm mx-auto mt-10 p-6 border border-slate-800 rounded-lg shadow-xl bg-slate-900/30 backdrop-blur-sm">
      <h2 className="text-2xl font-bold text-center mb-6 text-cyan-400 font-orbitron">
        Log in to play multiplayer
      </h2>
      <a
        href="/"
        className="mb-6 group relative flex items-center justify-center gap-3 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-bold py-4 px-10 rounded-sm transition-all duration-300 transform hover:scale-105 active:scale-95 neon-glow-cyan"
      >
        Back to Single Player
      </a>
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
          <input
            type="password"
            id="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="mt-1 block w-full p-2 border border-slate-700 rounded-md bg-slate-800 text-slate-100 focus:outline-none focus:ring-cyan-500 focus:border-cyan-500 sm:text-sm"
          />
        </div>

        {error && <p className="text-red-500 text-sm text-center">{error}</p>}

        <button
          type="submit"
          disabled={isLoading}
          className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-bold text-slate-950 bg-cyan-500 hover:bg-cyan-400 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-cyan-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLoading ? "Logging In..." : "Log In"}
        </button>
      </form>
      <div className="mt-4 text-center text-sm text-slate-400">
        Forgot your password?{" "}
        <button
          onClick={() => navigate("/forgot-password")}
          className="text-cyan-400 hover:underline"
        >
          Reset Password
        </button>
      </div>
      <div className="mt-2 text-center text-sm text-slate-400">
        Don't have an account?{" "}
        <button
          onClick={() => navigate("/register")}
          className="text-cyan-400 hover:underline"
        >
          Sign Up
        </button>
      </div>
    </div>
  );
};

export default LoginForm;
