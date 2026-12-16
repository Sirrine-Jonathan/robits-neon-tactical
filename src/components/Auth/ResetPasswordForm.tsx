import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { resetPasswordWithToken } from "../../services/authService";
import PasswordInput from "../common/PasswordInput";

const ResetPasswordForm: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setIsLoading(true);
    try {
      await resetPasswordWithToken(token, password);
      setDone(true);
    } catch (err: any) {
      setError(err.message);
    } finally { setIsLoading(false); }
  };

  return (
    <div className="max-w-md mx-auto mt-16 p-6 bg-slate-900 border border-slate-800 rounded-xl">
      <h1 className="text-2xl font-orbitron font-black text-cyan-400 mb-4">Choose a new password</h1>
      {done ? (
        <div className="space-y-4">
          <p role="status" className="text-slate-300 text-sm">Your password has been reset.</p>
          <button onClick={() => navigate("/login")}
            className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black py-2 rounded uppercase tracking-widest text-sm">
            Log in
          </button>
        </div>
      ) : !token ? (
        <div className="space-y-4">
          <p role="alert" className="text-red-400 text-sm">This reset link is invalid or has expired. Request a new one.</p>
          <button onClick={() => navigate("/forgot-password")}
            className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black py-2 rounded uppercase tracking-widest text-sm">
            Request a new link
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="new-password" className="block text-sm font-medium text-slate-300">New password</label>
            <PasswordInput id="new-password" toggleLabel="new password" autoComplete="new-password" required value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!error} aria-describedby={error ? "reset-error" : undefined}
              className="mt-1 block w-full p-2 border border-slate-700 rounded-md bg-slate-800 text-slate-100 sm:text-sm" />
          </div>
          <div>
            <label htmlFor="confirm-password" className="block text-sm font-medium text-slate-300">Confirm new password</label>
            <PasswordInput id="confirm-password" toggleLabel="confirm new password" autoComplete="new-password" required value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              aria-invalid={!!error} aria-describedby={error ? "reset-error" : undefined}
              className="mt-1 block w-full p-2 border border-slate-700 rounded-md bg-slate-800 text-slate-100 sm:text-sm" />
          </div>
          {error && <p id="reset-error" role="alert" className="text-red-400 text-sm">{error}</p>}
          <button type="submit" disabled={isLoading}
            className="w-full bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-black py-2 rounded uppercase tracking-widest text-sm">
            {isLoading ? "Resetting..." : "Reset password"}
          </button>
        </form>
      )}
    </div>
  );
};

export default ResetPasswordForm;
