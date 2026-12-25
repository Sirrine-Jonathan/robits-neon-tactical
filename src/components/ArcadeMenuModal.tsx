import React, { useState, useEffect } from 'react';
import { ARCADE_DEFAULTS } from '../game/defaults';
import { useNavigate } from 'react-router-dom';
import { Cpu, Play, Zap, Info, X, RefreshCw } from 'lucide-react';
import { API_BASE_URL } from '../../constants';
import { useAuth } from '../contexts/AuthContext';
import Modal from './common/Modal';
import { CardType, SpecialMove } from '../types';
import { normalizeSpecialMoves } from '../game/specials';
import { CardHandPicker } from './CardHandPicker';
import { GAME_DEFAULTS } from '../game/defaults';
import { normalizeEnabledCards } from '../game/cards';

interface ArcadeStatus {
    exists: boolean;
    gameId?: number;
    turn?: number;
    botCount?: number;
    botStats?: { name: string; coins: number }[];
}

interface ArcadeMenuModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ArcadeMenuModal: React.FC<ArcadeMenuModalProps> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { isAuthenticated, user, token } = useAuth();
  const [botCount, setBotCount] = useState(ARCADE_DEFAULTS.botCount);
  const specialMoves = normalizeSpecialMoves(undefined);
  const [cardHandSize, setCardHandSize] = useState<number>(GAME_DEFAULTS.cardHandSize);
  const [enabledCards, setEnabledCards] = useState<CardType[]>(normalizeEnabledCards(GAME_DEFAULTS.enabledCards));
  const [status, setStatus] = useState<ArcadeStatus | null>(null);
  const [isStartingNew, setIsStartingNew] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const fetchStatus = async () => {
    setIsLoading(true);
    const storageKey = isAuthenticated && user?.userId ? `arcade_state_${user.userId}` : "guest_arcade_state";
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      try {
        const state = JSON.parse(saved);
        setStatus({
          exists: true,
          turn: state.turnCount,
          botCount: state.enemies.length,
          botStats: state.enemies.map((e: any) => ({ name: e.name, coins: e.coins }))
        });
        setIsLoading(false);
        return;
      } catch (e) {
        localStorage.removeItem(storageKey);
      }
    }

    if (isAuthenticated && user?.userId && token) {
      try {
        const response = await fetch(`${API_BASE_URL}/get-singleplayer-game?checkOnly=true`, {
          headers: { Authorization: "Bearer " + token },
        });
        if (response.ok) {
          setStatus(await response.json());
          setIsLoading(false);
          return;
        }
      } catch (e) {
        // Keep the local campaign available if the legacy lookup fails.
      }
    }
    setStatus({ exists: false });
    setIsLoading(false);
  };

  useEffect(() => {
    if (isOpen) {
      fetchStatus();
      setIsStartingNew(false);
    }
  }, [isOpen, isAuthenticated, user?.userId, token]);

  const handleStart = () => {
    navigate(`/arcade?botCount=${botCount}&specialMoves=${specialMoves.join(',')}&cardHandSize=${cardHandSize}&enabledCards=${enabledCards.join(',')}${status?.exists ? '&forceNew=true' : ''}`);
    onClose();
  };

  const handleContinue = () => {
    navigate("/arcade");
    onClose();
  };

  const title = (
    <div className="flex items-center gap-2 text-cyan-400">
      <Cpu size={20} />
      <h3 className="font-orbitron font-bold uppercase tracking-wider">Arcade Terminal</h3>
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      className="max-w-md border-cyan-500/30"
    >
      <div className="p-6">
        {isLoading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-4">
            <RefreshCw size={32} className="text-cyan-500 animate-spin" />
            <span className="text-xs font-black text-cyan-500 uppercase tracking-[0.3em]">Syncing Data...</span>
          </div>
        ) : status?.exists && !isStartingNew ? (
          <div className="space-y-6">
            <div className="bg-slate-950/50 border border-slate-800 p-4 rounded-lg">
                <div className="flex items-center justify-between mb-4">
                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Active Session</span>
                    <span className="text-[10px] font-black text-cyan-500 uppercase tracking-widest bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">Turn {status.turn}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                    {status.botStats?.map((bot, i) => (
                        <div key={i} className="flex items-center justify-between bg-slate-900/50 px-2 py-1.5 rounded border border-slate-800/50">
                            <span className="text-[10px] font-bold text-slate-400">{bot.name}</span>
                            <span className="text-[10px] font-black text-yellow-500">{bot.coins}C</span>
                        </div>
                    ))}
                </div>
            </div>

            <div className="flex flex-col gap-3">
                <button
                    onClick={handleContinue}
                    className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-4 rounded-sm transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(6,182,212,0.3)]"
                >
                    <Play size={18} fill="currentColor" />
                    CONTINUE MISSION
                </button>
                <button
                    onClick={() => setIsStartingNew(true)}
                    className="w-full border border-rose-500/50 bg-rose-500/10 hover:bg-rose-500/20 text-white hover:text-rose-300 py-3 rounded font-orbitron text-xs font-bold tracking-widest text-center transition-colors"
                >
                    INITIALIZE NEW CAMPAIGN · OVERWRITES PROGRESS
                </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {isStartingNew && (
                <div className="bg-rose-500/10 border border-rose-500/20 p-3 rounded text-center mb-4">
                    <p className="text-[10px] text-rose-400 font-bold uppercase tracking-wider">Warning: New campaign will terminate active session</p>
                </div>
            )}
            
            <div className="flex flex-col items-center gap-4">
                <div className="flex flex-col items-center gap-2">
                    <span className="text-[10px] font-black text-cyan-500 uppercase tracking-[0.3em]">Combatant Density</span>
                    <div className="flex items-center gap-2 bg-slate-950 p-1 rounded-lg border border-slate-800">
                        {[1, 3, 5, 9].map(n => (
                            <button
                                key={n}
                                onClick={() => setBotCount(n)}
                                className={`px-4 py-1.5 rounded font-orbitron font-black text-sm transition-all ${
                                    botCount === n 
                                    ? "bg-cyan-500 text-slate-950 shadow-[0_0_15px_rgba(6,182,212,0.4)]" 
                                    : "text-slate-500 hover:text-slate-300"
                                }`}
                            >
                                {n}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="w-full text-left">
                    <p className="text-[10px] text-slate-400">Constant moves: Left, Forward, Right, Stay, Laser. Backward, Shoot, Shield, Blast, and Mine are cards; toggle them in the card setup below.</p>
                </div>
                <div className="w-full text-left">
                    <CardHandPicker value={cardHandSize} onChange={setCardHandSize} enabledCards={enabledCards} onEnabledCardsChange={setEnabledCards} />
                </div>
                <button
                    onClick={handleStart}
                    className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-4 rounded-sm transition-all shadow-[0_0_20px_rgba(6,182,212,0.3)]"
                >
                    INITIALIZE MISSION
                </button>

                {isStartingNew && (
                    <button
                        onClick={() => setIsStartingNew(false)}
                        className="text-sm text-white underline underline-offset-4 hover:text-cyan-300 uppercase font-bold tracking-widest transition-colors"
                    >
                        Back to current session
                    </button>
                )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

export default ArcadeMenuModal;
