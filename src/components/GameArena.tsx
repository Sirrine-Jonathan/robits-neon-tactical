// src/components/GameArena.tsx
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL } from '../../constants';

const GameArena: React.FC = () => {
  const navigate = useNavigate();
  const { token, isAuthenticated } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
        navigate('/login');
        return;
    }

    const initializeArcade = async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/get-singleplayer-game`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) throw new Error("Failed to initialize arcade session");
            const data = await response.json();
            navigate(`/game/${data.gameId}`);
        } catch (err: any) {
            setError(err.message);
        }
    };

    initializeArcade();
  }, [isAuthenticated, token, navigate]);

  if (error) {
      return (
          <div className="min-h-screen flex items-center justify-center bg-[#020617] text-white p-4">
              <div className="bg-red-900/20 border border-red-500 text-red-200 p-4 rounded-md text-center">
                  <p>Error: {error}</p>
                  <button onClick={() => navigate('/')} className="mt-4 bg-slate-800 px-4 py-2 rounded">Return to Menu</button>
              </div>
          </div>
      );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#020617] text-cyan-400 font-rajdhani">
      <div className="text-center animate-pulse">
          <h2 className="text-2xl font-orbitron font-black tracking-widest uppercase">Initializing Persistent Session</h2>
          <p className="text-slate-500 text-xs mt-2 uppercase tracking-[0.2em]">Linking Tactical Data...</p>
      </div>
    </div>
  );
};

export default GameArena;
