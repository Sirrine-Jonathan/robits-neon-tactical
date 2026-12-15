import React, { useState } from 'react';
import Modal from './common/Modal';
import { GAME_DEFAULTS } from '../game/defaults';
import { SpecialMove } from '../types';
import { normalizeSpecialMoves } from '../game/specials';
import { SpecialMovePicker } from './SpecialMovePicker';
import { Settings, Users, Target, Grid, ShieldAlert, ChevronDown, ChevronUp } from 'lucide-react';

interface CreateGameModalProps {
    isOpen: boolean;
    onClose: () => void;
    onCreate: (settings: { gridSize: number; coinsToWin: number; maxPlayers: number; enabledHazards: string[]; turnSequencing: "SEQUENTIAL" | "INTERLEAVED"; turnDeadlineHours: number; specialMoves: SpecialMove[] }) => Promise<void>;
    isLoading: boolean;
}

export const HAZARD_OPTIONS = [
    { id: "CONVEYOR", label: "Conveyors", desc: "Moves robots 1 tile" },
    { id: "ROTATOR", label: "Rotators", desc: "Rotates robots 90°" },
    { id: "INSTANT_ROTATOR", label: "Fast Rotators", desc: "Rotate mid-move" },
    { id: "PUSHER", label: "Pushers", desc: "Pushes robots off-tile" },
    { id: "SLICK", label: "Oil Slicks", desc: "Doubles move distance" },
    { id: "SHOCK", label: "System Shock", desc: "Skips next command" },
    { id: "SCRAMBLER", label: "Scramblers", desc: "Randomizes facing" },
    { id: "MAGNET", label: "Magnets", desc: "Pulls robots closer" },
    { id: "WARP", label: "Warp Nodes", desc: "Teleportation links" },
    { id: "COIN_SPAWNER", label: "Spawners (Required)", desc: "Generates new coins" },
];

const CreateGameModal: React.FC<CreateGameModalProps> = ({ isOpen, onClose, onCreate, isLoading }) => {
    const [gridSize, setGridSize] = useState(GAME_DEFAULTS.gridSize);
    const [coinsToWin, setCoinsToWin] = useState(GAME_DEFAULTS.coinsToWin);
    const [maxPlayers, setMaxPlayers] = useState(GAME_DEFAULTS.maxPlayers);
    const [enabledHazards, setEnabledHazards] = useState<string[]>([...GAME_DEFAULTS.enabledHazards]);
    const [turnSequencing, setTurnSequencing] = useState<"SEQUENTIAL" | "INTERLEAVED">(GAME_DEFAULTS.turnSequencing);
    const [turnDeadlineHours, setTurnDeadlineHours] = useState<number>(GAME_DEFAULTS.turnDeadlineHours);
    const [showHazards, setShowHazards] = useState(false);
    const [specialMoves, setSpecialMoves] = useState<SpecialMove[]>(normalizeSpecialMoves([...GAME_DEFAULTS.specialMoves]));

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        await onCreate({ gridSize, coinsToWin, maxPlayers, enabledHazards, turnSequencing, turnDeadlineHours, specialMoves });
        onClose();
    };

    const toggleHazard = (id: string) => {
        if (id === "COIN_SPAWNER") return;
        setEnabledHazards(prev => 
            prev.includes(id) ? prev.filter(h => h !== id) : [...prev, id]
        );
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
                        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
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
                        max="50"
                        value={coinsToWin}
                        onChange={(e) => setCoinsToWin(parseInt(e.target.value))}
                        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                    />
                    <div className="flex justify-between text-[8px] text-slate-600 font-bold uppercase">
                        <span>Blitz (1)</span>
                        <span>Long (50)</span>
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
                        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                    />
                    <div className="flex justify-between text-[8px] text-slate-600 font-bold uppercase">
                        <span>Duel (2)</span>
                        <span>Chaos (10)</span>
                    </div>
                </div>

                <label className="block space-y-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Turn Sequencing</span>
                    <select
                        aria-label="Turn sequencing"
                        value={turnSequencing}
                        onChange={(e) => setTurnSequencing(e.target.value as "SEQUENTIAL" | "INTERLEAVED")}
                        className="w-full bg-slate-800 text-cyan-300 border border-slate-700 rounded px-3 py-2 text-sm"
                    >
                        <option value="SEQUENTIAL">Full turns in order</option>
                        <option value="INTERLEAVED">One command at a time</option>
                    </select>
                    <span className="block text-[9px] text-slate-500">
                        Magnet sweeps occur after each full robot sequence in full-turn mode, or after each robot command in one-command-at-a-time mode.
                    </span>
                </label>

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

                <SpecialMovePicker value={specialMoves} onChange={setSpecialMoves} />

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
                            <span className="text-cyan-500">{enabledHazards.length} ACTIVE</span>
                            {showHazards ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </div>
                    </button>

                    {showHazards && (
                        <div className="grid grid-cols-1 gap-2 animate-in slide-in-from-top-2 duration-200">
                            {HAZARD_OPTIONS.map(h => (
                                <label 
                                    key={h.id} 
                                    className={`flex items-center justify-between p-2 rounded border cursor-pointer transition-all ${
                                        enabledHazards.includes(h.id) 
                                            ? "bg-cyan-900/20 border-cyan-500/30 text-cyan-100" 
                                            : "bg-slate-900/40 border-slate-800 text-slate-500"
                                    }`}
                                >
                                    <div className="flex flex-col">
                                        <span className="text-[10px] font-bold uppercase">{h.label}</span>
                                        <span className="text-[8px] opacity-60">{h.desc}</span>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={enabledHazards.includes(h.id)}
                                        disabled={h.id === "COIN_SPAWNER"}
                                        title={h.id === "COIN_SPAWNER" ? "Required for coin spawning" : undefined}
                                        onChange={() => toggleHazard(h.id)}
                                        className="sr-only"
                                    />
                                    <div className={`w-4 h-4 rounded border flex items-center justify-center ${
                                        enabledHazards.includes(h.id) ? "bg-cyan-500 border-cyan-400" : "border-slate-700"
                                    }`}>
                                        {enabledHazards.includes(h.id) && (
                                            <div className="w-1.5 h-1.5 bg-slate-950 rounded-full" />
                                        )}
                                    </div>
                                </label>
                            ))}
                        </div>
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
                        {isLoading ? 'Creating match...' : 'Create Match'}
                    </button>
                </div>
            </form>
        </Modal>
    );
};

export default CreateGameModal;
