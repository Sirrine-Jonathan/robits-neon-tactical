import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { requestPasswordReset } from "../../services/authService";

const ForgotPasswordForm: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    await requestPasswordReset(email.trim());
    setIsLoading(false);
    setSent(true);
  };

  return (
    <div className="max-w-md mx-auto mt-16 p-6 bg-slate-900 border border-slate-800 rounded-xl">
      <h1 className="text-2xl font-orbitron font-black text-cyan-400 mb-4">Forgot password</h1>
      {sent ? (
        <p role="status" className="text-slate-300 text-sm">
          If an account exists for that email, a password reset link is on its way.
          Check your inbox, then follow the link to choose a new password.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="reset-email" className="block text-sm font-medium text-slate-300">Email Address</label>
            <input id="reset-email" type="email" autoComplete="email" required value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 block w-full p-2 border border-slate-700 rounded-md bg-slate-800 text-slate-100 sm:text-sm" />
          </div>
          <button type="submit" disabled={isLoading}
            className="w-full bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-black py-2 rounded uppercase tracking-widest text-sm">
            {isLoading ? "Sending..." : "Send reset link"}
          </button>
        </form>
      )}
      <div className="mt-4 text-center text-sm text-slate-400">
        <button onClick={() => navigate("/login")} className="text-cyan-400 hover:underline">Back to log in</button>
      </div>
    </div>
  );
};

export default ForgotPasswordForm;
