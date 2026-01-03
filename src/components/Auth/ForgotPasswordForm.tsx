// src/components/Auth/ForgotPasswordForm.tsx
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { requestPasswordReset } from '../../services/authService';

const ForgotPasswordForm: React.FC = () => {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setIsLoading(true);

    try {
      await requestPasswordReset(email);
      setMessage('If an account with that email exists, a password reset email has been sent.');
      // Optionally redirect to a page indicating success and prompting to check email
      // navigate('/check-email'); 
    } catch (err: any) {
      setError(err.message || 'Password reset request failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-sm mx-auto mt-10 p-6 border border-slate-800 rounded-lg shadow-xl bg-slate-900/30 backdrop-blur-sm">
      <h2 className="text-2xl font-bold text-center mb-6 text-fuchsia-400 font-orbitron">Forgot Password?</h2>
      <p className="text-center text-slate-400 mb-4 text-sm">Enter your email address and we'll send you a link to reset your password.</p>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-300">Email Address</label>
          <input
            type="email"
            id="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="mt-1 block w-full p-2 border border-slate-700 rounded-md bg-slate-800 text-slate-100 focus:outline-none focus:ring-fuchsia-500 focus:border-fuchsia-500 sm:text-sm"
          />
        </div>

        {error && <p className="text-red-500 text-sm text-center">{error}</p>}
        {message && <p className="text-green-500 text-sm text-center">{message}</p>}

        <button
          type="submit"
          disabled={isLoading}
          className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-bold text-slate-950 bg-fuchsia-600 hover:bg-fuchsia-500 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-fuchsia-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLoading ? 'Sending...' : 'Send Reset Link'}
        </button>
      </form>
      <div className="mt-4 text-center text-sm text-slate-400">
        Remember your password?{' '}
        <button onClick={() => navigate('/login')} className="text-fuchsia-400 hover:underline">
          Log In
        </button>
      </div>
    </div>
  );
};

export default ForgotPasswordForm;