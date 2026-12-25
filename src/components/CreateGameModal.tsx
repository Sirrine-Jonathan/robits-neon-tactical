import React, { useState } from 'react';
import Modal from './common/Modal';
import { GAME_DEFAULTS, MAX_COINS_TO_WIN } from '../game/defaults';
import { normalizeEnabledCards } from '../game/cards';
import { CardType, SpecialMove } from '../types';
import { normalizeSpecialMoves } from '../game/specials';
import { CardHandPicker } from './CardHandPicker';
import { Settings, Users, Target, Grid, ShieldAlert, ChevronDown, ChevronUp } from 'lucide-react';

interface CreateGameModalProps {
    isOpen: boolean;
    onClose: () => void;
    onCreate: (settings: { gridSize: number; coinsToWin: number; maxPlayers: number; enabledHazards: string[]; turnSequencing: "SEQUENTIAL" | "INTERLEAVED"; turnDeadlineHours: number; specialMoves: SpecialMove[]; cardHandSize: number; enabledCards: CardType[]; humansOnly: boolean; fillWithBots: boolean }) => Promise<void>;
    isLoading: boolean;
}

export { HAZARD_OPTIONS } from "./HazardPicker";
import { HazardPicker } from "./HazardPicker";

const CreateGameModal: React.FC<CreateGameModalProps> = ({ isOpen, onClose, onCreate, isLoading }) => {
    const [gridSize, setGridSize] = useState<number>(GAME_DEFAULTS.gridSize);
    const [coinsToWin, setCoinsToWin] = useState<number>(GAME_DEFAULTS.coinsToWin);
    const [maxPlayers, setMaxPlayers] = useState<number>(GAME_DEFAULTS.maxPlayers);
    const [enabledHazards, setEnabledHazards] = useState<string[]>([...GAME_DEFAULTS.enabledHazards]);
    const [turnDeadlineHours, setTurnDeadlineHours] = useState<number>(GAME_DEFAULTS.turnDeadlineHours);
    const [showHazards, setShowHazards] = useState(true);
    const specialMoves = normalizeSpecialMoves([...GAME_DEFAULTS.specialMoves]);
    const [cardHandSize, setCardHandSize] = useState<number>(GAME_DEFAULTS.cardHandSize);
    const [enabledCards, setEnabledCards] = useState<CardType[]>(normalizeEnabledCards(GAME_DEFAULTS.enabledCards));
    const [humansOnly, setHumansOnly] = useState(false);
    const [fillWithBots, setFillWithBots] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        await onCreate({ gridSize, coinsToWin, maxPlayers, enabledHazards, turnSequencing: "INTERLEAVED", turnDeadlineHours, specialMoves, cardHandSize, enabledCards, humansOnly, fillWithBots });
        onClose();
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={
                <div className="flex items-center gap-2 text-cyan-400">
                    <Settings size={20} />
                    <span className="font-orbitron font-black uppercase tracking-wider text-sm md:text-base">Mission Configuration</span>
                </div>
            }
            className="max-w-md max-h-[90vh] flex flex-col"
        >
            <form onSubmit={handleSubmit} className="flex-grow overflow-y-auto p-6 space-y-6 custom-scrollbar">
                {/* Grid Size */}
                <div className="space-y-3">
                    <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                            <Grid size={14} /> Arena Scale
                        </label>
                        <span className="text-cyan-400 font-mono font-bold">{gridSize}x{gridSize}</span>
                    </div>
                    <input
                        type="range"
                        min="4"
                        max="20"
                        step="2"
                        value={gridSize}
                        onChange={(e) => setGridSize(parseInt(e.target.value))}
                        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500 touch-pan-y"
                    />
                    <div className="flex justify-between text-[8px] text-slate-600 font-bold uppercase">
                        <span>Tactical (4x4)</span>
                        <span>Standard (12x12)</span>
                        <span>Massive (20x20)</span>
                    </div>
                </div>

                {/* Coins to Win */}
                <div className="space-y-3">
                    <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                            <Target size={14} /> Objective Target
                        </label>
                        <span className="text-cyan-400 font-mono font-bold">{coinsToWin} Coins</span>
                    </div>
                    <input
                        type="range"
                        min="1"
                        max={MAX_COINS_TO_WIN}
                        value={coinsToWin}
                        onChange={(e) => setCoinsToWin(parseInt(e.target.value))}
                        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500 touch-pan-y"
                    />
                    <div className="flex justify-between text-[8px] text-slate-600 font-bold uppercase">
                        <span>Blitz (1)</span>
                        <span>Long (18)</span>
                    </div>
                </div>

                {/* Max Players */}
                <div className="space-y-3 border-b border-slate-800 pb-6">
                    <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                            <Users size={14} /> Deployment Limit
                        </label>
                        <span className="text-cyan-400 font-mono font-bold">{maxPlayers} Operators</span>
                    </div>
                    <input
                        type="range"
                        min="2"
                        max="10"
                        value={maxPlayers}
                        onChange={(e) => setMaxPlayers(parseInt(e.target.value))}
                        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500 touch-pan-y"
                    />
                    <div className="flex justify-between text-[8px] text-slate-600 font-bold uppercase">
                        <span>Duel (2)</span>
                        <span>Chaos (10)</span>
                    </div>
                </div>


                <label className="block space-y-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Turn Deadline</span>
                    <select
                        aria-label="Turn deadline"
                        value={turnDeadlineHours}
                        onChange={(e) => setTurnDeadlineHours(parseInt(e.target.value))}
                        className="w-full bg-slate-800 text-cyan-300 border border-slate-700 rounded px-3 py-2 text-sm"
                    >
                        <option value={1}>1 hour</option>
                        <option value={6}>6 hours</option>
                        <option value={12}>12 hours</option>
                        <option value={24}>24 hours</option>
                        <option value={48}>48 hours</option>
                        <option value={72}>3 days</option>
                        <option value={168}>7 days</option>
                    </select>
                    <span className="block text-[9px] text-slate-500">
                        Operators who have not locked in by the deadline auto-STAY for that turn. A reminder goes out before expiry.
                    </span>
                </label>

                <fieldset className="space-y-2">
                    <legend className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Bots</legend>
                    <label className="flex items-center gap-2 text-sm text-slate-300">
                        <input type="checkbox" checked={fillWithBots} disabled={humansOnly}
                            onChange={(e) => setFillWithBots(e.target.checked)} className="accent-amber-400" />
                        Fill empty slots with bots when the game starts
                    </label>
                    <label className="flex items-center gap-2 text-sm text-slate-300">
                        <input type="checkbox" checked={humansOnly}
                            onChange={(e) => { setHumansOnly(e.target.checked); if (e.target.checked) setFillWithBots(false); }} className="accent-cyan-400" />
                        Humans only, no bots
                    </label>
                    <span className="block text-[9px] text-slate-500">Bots are always labeled BOT and plan from the public board only. They never see programmed moves.</span>
                </fieldset>

                <p className="text-[10px] text-slate-400">Constant moves: Left, Forward, Right, Stay, Laser. Backward, Shoot, Shield, Blast, and Mine are cards; toggle them in the card setup below.</p>

                <CardHandPicker value={cardHandSize} onChange={setCardHandSize} enabledCards={enabledCards} onEnabledCardsChange={setEnabledCards} />

                {/* Hazard Toggles */}
                <div className="space-y-4">
                    <button 
                        type="button"
                        onClick={() => setShowHazards(!showHazards)}
                        className="w-full flex justify-between items-center text-[10px] font-black text-slate-400 uppercase tracking-widest hover:text-cyan-400 transition-colors"
                    >
                        <div className="flex items-center gap-2">
                            <ShieldAlert size={14} /> Hazard Protocols
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-cyan-500">{enabledHazards.filter((h) => h !== "COIN_SPAWNER").length} ACTIVE</span>
                            {showHazards ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </div>
                    </button>

                    {showHazards && (
                        <HazardPicker value={enabledHazards} onChange={setEnabledHazards} />
                    )}
                </div>

                <div className="pt-4 flex gap-3 sticky bottom-0 bg-slate-900 pb-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="flex-1 px-4 py-3 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 font-bold uppercase tracking-widest text-[10px] transition-colors"
                    >
                        Abort
                    </button>
                    <button
                        type="submit"
                        disabled={isLoading}
                        className="flex-1 px-4 py-3 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-black uppercase tracking-widest text-[10px] transition-all shadow-[0_0_15px_rgba(8,145,178,0.3)] disabled:opacity-50"
                    >
                        {isLoading ? 'Creating game...' : 'Create Game'}
                    </button>
                </div>
            </form>
        </Modal>
    );
};

export default CreateGameModal;
