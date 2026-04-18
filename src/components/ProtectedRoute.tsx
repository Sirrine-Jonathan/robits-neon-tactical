// src/components/ProtectedRoute.tsx
import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

const ProtectedRoute: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  // While authentication state is being checked, show a loading indicator.
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white">
        Loading authentication state...
      </div>
    );
  }

  // If the user is not authenticated, redirect them to the login page.
  // Store the current location to redirect them back after login.
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // If authenticated, render the child components (the protected page).
  return children ? <>{children}</> : <Outlet />;
};

export default ProtectedRoute;
