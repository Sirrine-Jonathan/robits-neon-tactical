// src/components/Auth/VerifyEmailPage.tsx
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { verifyUserEmail } from '../../services/authService';

const VerifyEmailPage: React.FC = () => {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const token = params.get('token');

    if (!token) {
      setError('Invalid or missing verification token.');
      setMessage(null);
      return;
    }

    const verifyEmail = async () => {
      try {
        const response = await verifyUserEmail(token);
        setMessage(response.message || 'Email verified successfully!');
        setError(null);
        // Optionally redirect to login after a short delay
        setTimeout(() => navigate('/login'), 3000);
      } catch (err: any) {
        setError(err.message || 'Email verification failed. Please try again.');
        setMessage(null);
      }
    };

    verifyEmail();
  }, [location.search, navigate]);

  return (
    <div className="max-w-lg mx-auto mt-20 p-6 text-center border border-slate-800 rounded-lg shadow-xl bg-slate-900/30 backdrop-blur-sm">
      <h2 className="text-2xl font-bold mb-4 text-cyan-400 font-orbitron">Email Verification</h2>
      {error && (
        <div className="p-3 border border-red-600 bg-red-900/50 rounded text-red-400 text-sm mb-4">
          {error}
        </div>
      )}
      {message && (
        <div className="p-3 border border-green-600 bg-green-900/50 rounded text-green-400 text-sm mb-4">
          {message}
        </div>
      )}
      {!error && !message && (
        <p className="text-slate-400">Verifying your email...</p>
      )}
      <div className="mt-6">
        <button onClick={() => navigate('/login')} className="text-cyan-400 hover:underline text-sm">
          Go to Login
        </button>
      </div>
    </div>
  );
};

export default VerifyEmailPage;
