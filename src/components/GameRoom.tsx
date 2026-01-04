// src/components/GameRoom.tsx
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import BattleArena from './BattleArena';
import { BattleState } from '../../types';
import { API_BASE_URL } from '../../constants';

const GameRoom: React.FC = () => {
  const { gameId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();
  const { token, isAuthenticated } = useAuth();
  const [gameState, setGameState] = useState<BattleState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      navigate('/login');
      return;
    }
    if (!gameId) {
      setError("Game ID is missing from the URL.");
      setIsLoading(false);
      return;
    }

    const fetchGameState = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/get-game-state/${gameId}`, {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.message || `Failed to fetch game state: ${response.status}`);
        }

        const data = await response.json();
        setGameState(data.gameState);
      } catch (err: any) {
        console.error("Error fetching game state:", err);
        setError(err.message || "An unknown error occurred while fetching game state.");
      } finally {
        setIsLoading(false);
      }
    };

    fetchGameState();
  }, [gameId, isAuthenticated, navigate, token]);

  const handleQuitGame = () => {
    // In multiplayer, quitting might involve marking player as disconnected
    // For now, simply navigate back to lobby
    navigate('/lobby');
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white">
        Loading game...
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white p-4">
        <div className="bg-red-900/20 border border-red-500 text-red-200 p-4 rounded-md">
          Error: {error}
          <button onClick={() => navigate('/lobby')} className="mt-4 block w-full bg-red-700 hover:bg-red-600 px-4 py-2 rounded">
            Back to Lobby
          </button>
        </div>
      </div>
    );
  }

  if (!gameState) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white">
        Game state not available.
      </div>
    );
  }

  return (
    <BattleArena onQuit={handleQuitGame} initialBattleState={gameState} />
  );
};

export default GameRoom;
