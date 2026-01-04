// src/components/GameArena.tsx
import React from 'react';
import { useNavigate } from 'react-router-dom';
import BattleArena from './BattleArena';

const GameArena: React.FC = () => {
  const navigate = useNavigate();

  // Function to handle quitting the arena, navigating back to the main menu/root
  const handleQuit = () => {
    navigate('/');
  };

  return (
    <div className="min-h-screen text-slate-100 selection:bg-cyan-500 selection:text-white font-rajdhani bg-[#020617]">
      <BattleArena onQuit={handleQuit} />
    </div>
  );
};

export default GameArena;
