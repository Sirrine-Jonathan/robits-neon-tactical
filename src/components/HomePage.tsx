// src/components/HomePage.tsx
import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

const HomePage: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isLoading) {
      if (isAuthenticated) {
        navigate('/arcade', { replace: true });
      } else {
        navigate('/login', { replace: true });
      }
    }
  }, [isLoading, isAuthenticated, navigate]);

  // Show loading indicator while auth state is being determined
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white">
        Loading authentication state...
      </div>
    );
  }

  // This component effectively acts as a router guard for the root path
  return null; // Nothing to render directly, navigation handles it
};

export default HomePage;
