// src/components/Auth/ResetPasswordForm.tsx
import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { resetUserPassword } from '../../services/authService';
import { Eye, EyeOff } from 'lucide-react';

const ResetPasswordForm: React.FC = () => {
  const [token, setToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();

  // Extract token from URL query parameters on component mount
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tokenParam = params.get('token');
    if (tokenParam) {
      setToken(tokenParam);
    } else {
      setError('Invalid or missing password reset token.');
    }
  }, [location.search]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setIsLoading(true);

    if (!token) {
      setError('Invalid or missing password reset token.');
      setIsLoading(false);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New password and confirmation password do not match.');
      setIsLoading(false);
      return;
    }
    
    // Basic password strength check (e.g., minimum length)
    if (newPassword.length < 8) {
        setError('Password must be at least 8 characters long.');
        setIsLoading(false);
        return;
    }

    try {
      await resetUserPassword({ token, newPassword, confirmPassword });
      setMessage('Password reset successfully. You can now log in with your new password.');
      // Optionally redirect to login page after a short delay
      setTimeout(() => navigate('/login'), 3000); 
    } catch (err: any) {
      setError(err.message || 'Password reset failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-sm mx-auto mt-10 p-6 border border-slate-800 rounded-lg shadow-xl bg-slate-900/30 backdrop-blur-sm">
      <h2 className="text-2xl font-bold text-center mb-6 text-fuchsia-400 font-orbitron">Reset Your Password</h2>
      
      {error && (
        <div className="mb-4 p-3 border border-red-600 bg-red-900/50 rounded text-red-400 text-sm text-center">
          {error}
          {!token && ( // If token was missing, prompt to request reset again
            <button onClick={() => navigate('/forgot-password')} className="mt-2 text-fuchsia-400 hover:underline">
              Request Reset Link
            </button>
          )}
        </div>
      )}

      {message && (
        <div className="mb-4 p-3 border border-green-600 bg-green-900/50 rounded text-green-400 text-sm text-center">
          {message}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {!error && token && ( // Only show password fields if token is valid/present and no critical error
          <>
            <div>
              <label htmlFor="newPassword" className="block text-sm font-medium text-slate-300">New Password</label>
              <div className="mt-1 relative">
                <input
                  type={showPassword ? "text" : "password"}
                  id="newPassword"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  className="block w-full p-2 pr-10 border border-slate-700 rounded-md bg-slate-800 text-slate-100 focus:outline-none focus:ring-fuchsia-500 focus:border-fuchsia-500 sm:text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-fuchsia-400 transition-colors"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-slate-300">Confirm New Password</label>
              <div className="mt-1 relative">
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  id="confirmPassword"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={8}
                  className="block w-full p-2 pr-10 border border-slate-700 rounded-md bg-slate-800 text-slate-100 focus:outline-none focus:ring-fuchsia-500 focus:border-fuchsia-500 sm:text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-fuchsia-400 transition-colors"
                >
                  {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || !token}
              className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-bold text-slate-950 bg-fuchsia-600 hover:bg-fuchsia-500 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-fuchsia-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Resetting...' : 'Reset Password'}
            </button>
          </>
        )}
      </form>
      <div className="mt-4 text-center text-sm text-slate-400">
        Need to log in?{' '}
        <button onClick={() => navigate('/login')} className="text-fuchsia-400 hover:underline">
          Log In
        </button>
      </div>
    </div>
  );
};

export default ResetPasswordForm;
