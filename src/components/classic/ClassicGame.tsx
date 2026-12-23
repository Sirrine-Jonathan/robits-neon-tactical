import React from "react";
import { useNavigate } from "react-router-dom";
import { BattleState, Direction, Hazard, RobotState, Team } from "../../types";
import { API_BASE_URL } from "../../game/utils";
import { useAuth } from "../../contexts/AuthContext";
import { isClassicAllowed } from "../../game/classic/access";
import {
  CARD_LABELS,
  ClassicCard,
  ClassicRobot,
  ClassicState,
  ClassicStep,
  DIR_NAMES,
  REGISTERS,
  dealHands,
  executeRound,
  newClassicGame,
  startNextRound,
} from "../../game/classic/engine";
import { chooseClassicProgram } from "../../game/classic/bot";
import { BoardGrid } from "../game/GameBoard";

const BOT_NAMES = ["DELTA", "VECTOR", "PISTON"];
const BOT_COLORS = ["#f43f5e", "#a855f7", "#f59e0b"];

function toBattle(state: ClassicState, robots: ClassicRobot[]): BattleState {
  const toRobot = (r: ClassicRobot, isPlayer: boolean): RobotState => ({
    id: r.id,
    name: r.name,
    team: isPlayer ? Team.PLAYER : Team.ENEMY,
    isBot: r.isBot,
    position: r.pos,
    facing: r.facing,
    maxHp: 10,
    currentHp: Math.max(0, 10 - r.damage),
    coins: r.nextCheckpoint - 1,
    color: r.color,
    skipCommandFlag: false,
  });
  const hazards: Hazard[] = [];
  const walls = [];
  for (const tile of state.course.tiles) {
    if (tile.kind === "wall") walls.push(tile.pos);
    else if (tile.kind === "conveyor")
      hazards.push({ type: "CONVEYOR", pos: tile.pos, dir: tile.dir });
    else if (tile.kind === "express")
      hazards.push({ type: "CLASSIC_EXPRESS", pos: tile.pos, dir: tile.dir });
    else if (tile.kind === "pit") hazards.push({ type: "CLASSIC_PIT", pos: tile.pos });
    else if (tile.kind === "gear_cw") hazards.push({ type: "CLASSIC_GEAR_CW", pos: tile.pos });
    else if (tile.kind === "gear_ccw") hazards.push({ type: "CLASSIC_GEAR_CCW", pos: tile.pos });
    else if (tile.kind === "pusher")
      hazards.push({ type: "CLASSIC_PUSHER", pos: tile.pos, dir: tile.dir, registers: tile.registers });
    else if (tile.kind === "laser")
      hazards.push({ type: "CLASSIC_LASER", pos: tile.pos, dir: tile.dir });
    else if (tile.kind === "repair") hazards.push({ type: "CLASSIC_REPAIR", pos: tile.pos });
    else if (tile.kind === "checkpoint")
      hazards.push({ type: "CLASSIC_CHECKPOINT", pos: tile.pos, checkpoint: tile.checkpoint });
  }
  return {
    gridSize: state.course.gridSize,
    coinsToWin: state.course.checkpointCount,
    turn: Team.PLAYER,
    phase: "PROGRAMMING",
    isThinking: false,
    playerRobot: toRobot(robots[0], true),
    enemies: robots.slice(1).map((r) => toRobot(r, false)),
    walls,
    coins: [],
    hazards,
    turnCount: state.round,
  };
}

interface SavedClassic {
  state: ClassicState;
  hand: ClassicCard[];
  botHands: Record<string, ClassicCard[]>;
  draft: (string | null)[];
}

export default function ClassicGame() {
  const navigate = useNavigate();
  const { user, token, isAuthenticated } = useAuth();
  const [access, setAccess] = React.useState<"checking" | "allowed" | "denied">("checking");
  const [game, setGame] = React.useState<ClassicState | null>(null);
  const [hand, setHand] = React.useState<ClassicCard[]>([]);
  const [botHands, setBotHands] = React.useState<Record<string, ClassicCard[]>>({});
  const [registers, setRegisters] = React.useState<(ClassicCard | null)[]>(
    Array(REGISTERS).fill(null)
  );
  const [powerDown, setPowerDown] = React.useState(false);
  const [steps, setSteps] = React.useState<ClassicStep[]>([]);
  const [stepIndex, setStepIndex] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const [roundNotes, setRoundNotes] = React.useState<string[]>([]);
  const storageKey = `classic_state_${user?.username ?? "guest"}`;

  // Server is authoritative. The client list only avoids naming the
  // mode to anyone else; direct visits by non-allowlisted players
  // bounce home without explanation.
  React.useEffect(() => {
    if (!isAuthenticated || !user || !isClassicAllowed(user.username) || !token) {
      setAccess("denied");
      return;
    }
    fetch(`${API_BASE_URL}/classic-access`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : { allowed: false }))
      .then((d) => setAccess(d.allowed ? "allowed" : "denied"))
      .catch(() => setAccess("denied"));
  }, [isAuthenticated, user, token]);

  React.useEffect(() => {
    if (access === "denied") navigate("/", { replace: true });
  }, [access, navigate]);

  const startGame = React.useCallback(() => {
    const state = newClassicGame([
      { id: "you", name: user?.username ?? "You", isBot: false, color: "#22d3ee" },
      ...BOT_NAMES.map((name, i) => ({
        id: `bot-${i}`,
        name,
        isBot: true,
        color: BOT_COLORS[i],
      })),
    ]);
    const hands = dealHands(state, Math.random);
    setGame(state);
    setHand(hands.you);
    setBotHands(hands);
    setRegisters(state.robots[0].locked.map((c) => c));
    setPowerDown(false);
    setSteps([]);
    setRoundNotes([]);
  }, [user?.username]);

  React.useEffect(() => {
    if (access !== "allowed" || game) return;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as SavedClassic;
        setGame(parsed.state);
        setHand(parsed.hand);
        setBotHands(parsed.botHands);
        const byId = new Map(parsed.hand.map((c) => [c.id, c]));
        setRegisters(
          parsed.state.robots[0].locked.map(
            (locked, i) => locked ?? (parsed.draft[i] ? byId.get(parsed.draft[i]!) ?? null : null)
          )
        );
        return;
      }
    } catch {
      localStorage.removeItem(storageKey);
    }
    startGame();
  }, [access, game, startGame, storageKey]);

  // Draft autosave, consistent with arcade behavior.
  React.useEffect(() => {
    if (!game || steps.length) return;
    const saved: SavedClassic = {
      state: game,
      hand,
      botHands,
      draft: registers.map((c) => c?.id ?? null),
    };
    localStorage.setItem(storageKey, JSON.stringify(saved));
  }, [game, hand, botHands, registers, steps.length, storageKey]);

  React.useEffect(() => {
    if (!playing || stepIndex >= steps.length - 1) return;
    const timer = setTimeout(() => setStepIndex((i) => i + 1), 900);
    return () => clearTimeout(timer);
  }, [playing, stepIndex, steps.length]);

  if (access !== "allowed" || !game) {
    return <div className="p-8 text-center text-slate-400">Loading...</div>;
  }

  const you = game.robots[0];
  const inPlayback = steps.length > 0;
  const displayRobots = inPlayback ? steps[stepIndex].robots : game.robots;
  const battle = toBattle(game, displayRobots);
  const usedIds = new Set(registers.filter(Boolean).map((c) => c!.id));
  const allFilled = registers.every(Boolean);
  const gameOver = Boolean(game.winnerId) && (!inPlayback || stepIndex >= steps.length - 1);
  const winner = game.robots.find((r) => r.id === game.winnerId);

  const placeCard = (card: ClassicCard) => {
    if (powerDown || usedIds.has(card.id)) return;
    const slot = registers.findIndex((c, i) => !c && !you.locked[i]);
    if (slot < 0) return;
    const next = [...registers];
    next[slot] = card;
    setRegisters(next);
  };

  const removeCard = (index: number) => {
    if (you.locked[index]) return;
    const next = [...registers];
    next[index] = null;
    setRegisters(next);
  };

  const submit = () => {
    const state: ClassicState = JSON.parse(JSON.stringify(game));
    state.robots[0].powerDown = powerDown;
    const programs: Record<string, (ClassicCard | null)[]> = {
      you: powerDown ? Array(REGISTERS).fill(null) : registers,
    };
    for (const bot of state.robots.slice(1)) {
      programs[bot.id] = chooseClassicProgram({
        state,
        robotId: bot.id,
        hand: botHands[bot.id] ?? [],
      });
    }
    const result = executeRound(state, programs);
    setGame(state);
    setSteps(result);
    setStepIndex(0);
    setPlaying(true);
  };

  const nextRound = () => {
    const state: ClassicState = JSON.parse(JSON.stringify(game));
    const notes = startNextRound(state);
    const hands = dealHands(state, Math.random);
    setGame(state);
    setHand(hands.you);
    setBotHands(hands);
    setRegisters(state.robots[0].locked.map((c) => c));
    setPowerDown(false);
    setSteps([]);
    setStepIndex(0);
    setPlaying(false);
    setRoundNotes(notes);
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 text-slate-100">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-orbitron text-2xl font-black uppercase tracking-widest text-cyan-300">
            Classic
          </h1>
          <p className="text-sm text-slate-400">
            {game.course.name}. Round {game.round}. Register checkpoints 1 to{" "}
            {game.course.checkpointCount} in order. First to the final checkpoint wins.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => { localStorage.removeItem(storageKey); startGame(); }}
            className="rounded border border-slate-700 px-3 py-2 text-xs font-bold uppercase tracking-widest hover:border-cyan-400"
          >
            New game
          </button>
          <button
            onClick={() => navigate("/")}
            className="rounded border border-slate-700 px-3 py-2 text-xs font-bold uppercase tracking-widest hover:border-cyan-400"
          >
            Exit
          </button>
        </div>
      </header>

      <section aria-label="Race status" className="mb-4 grid gap-2 sm:grid-cols-4">
        {displayRobots.map((r) => (
          <div key={r.id} className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
            <p className="font-orbitron font-black" style={{ color: r.color }}>
              {r.name}
              {r.isBot ? " (BOT)" : ""}
            </p>
            <p className="text-sm text-slate-300">
              Next checkpoint {Math.min(r.nextCheckpoint, game.course.checkpointCount)} of{" "}
              {game.course.checkpointCount}. Damage {r.damage}. Lives {Math.max(0, r.lives)}.
              {r.destroyed ? " Destroyed." : r.eliminated ? " Eliminated." : ""}
            </p>
          </div>
        ))}
      </section>

      <BoardGrid
        battle={battle}
        ariaLabel={`Classic factory floor, round ${game.round}. You are at column ${displayRobots[0].pos.x + 1}, row ${displayRobots[0].pos.y + 1}, facing ${DIR_NAMES[displayRobots[0].facing]}.`}
      />

      <details className="mt-4 rounded-lg border border-slate-800 bg-slate-900/70 p-3">
        <summary className="cursor-pointer text-xs font-black uppercase tracking-widest text-cyan-300">
          Board summary (text)
        </summary>
        <ul className="mt-2 space-y-1 text-sm text-slate-300">
          {displayRobots.map((r) => (
            <li key={r.id}>
              {r.name}: column {r.pos.x + 1}, row {r.pos.y + 1}, facing{" "}
              {DIR_NAMES[r.facing]}, next checkpoint {r.nextCheckpoint}, damage {r.damage},
              lives {Math.max(0, r.lives)}.
            </li>
          ))}
          {game.course.tiles
            .filter((t) => t.kind === "checkpoint")
            .map((t) => (
              <li key={t.checkpoint}>
                Checkpoint {t.checkpoint}: column {t.pos.x + 1}, row {t.pos.y + 1}.
              </li>
            ))}
          <li>
            Pits:{" "}
            {game.course.tiles
              .filter((t) => t.kind === "pit")
              .map((t) => `column ${t.pos.x + 1}, row ${t.pos.y + 1}`)
              .join("; ")}
            . Repair tiles:{" "}
            {game.course.tiles
              .filter((t) => t.kind === "repair")
              .map((t) => `column ${t.pos.x + 1}, row ${t.pos.y + 1}`)
              .join("; ")}
            .
          </li>
        </ul>
      </details>

      {roundNotes.length > 0 && !inPlayback && (
        <div aria-live="polite" className="mt-4 rounded-lg border border-cyan-900 bg-cyan-950/40 p-3 text-sm">
          {roundNotes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}

      {gameOver ? (
        <section aria-live="polite" className="mt-6 rounded-lg border border-yellow-500/50 bg-yellow-950/30 p-6 text-center">
          <h2 className="font-orbitron text-xl font-black uppercase tracking-widest text-yellow-300">
            {winner?.id === "you" ? "You win the race" : `${winner?.name ?? "A bot"} wins the race`}
          </h2>
          <button
            onClick={() => { localStorage.removeItem(storageKey); startGame(); }}
            className="mt-4 rounded bg-cyan-500 px-6 py-3 font-orbitron font-black uppercase tracking-widest text-slate-950"
          >
            Race again
          </button>
        </section>
      ) : inPlayback ? (
        <section aria-label="Round playback" className="mt-6 space-y-3">
          <p aria-live="polite" className="min-h-12 rounded-lg border border-slate-800 bg-slate-900/70 p-3">
            {steps[stepIndex].narration}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setPlaying((p) => !p)}
              className="rounded border border-slate-700 px-4 py-2 text-xs font-bold uppercase tracking-widest"
            >
              {playing ? "Pause" : "Play"}
            </button>
            <button
              onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
              className="rounded border border-slate-700 px-4 py-2 text-xs font-bold uppercase tracking-widest"
            >
              Next step
            </button>
            <button
              onClick={() => { setPlaying(false); setStepIndex(steps.length - 1); }}
              className="rounded border border-slate-700 px-4 py-2 text-xs font-bold uppercase tracking-widest"
            >
              Skip playback
            </button>
            {stepIndex >= steps.length - 1 && (
              <button
                onClick={nextRound}
                className="rounded bg-cyan-500 px-4 py-2 font-orbitron text-xs font-black uppercase tracking-widest text-slate-950"
              >
                Program round {game.round + 1}
              </button>
            )}
          </div>
          <details className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
            <summary className="cursor-pointer text-xs font-black uppercase tracking-widest text-cyan-300">
              Full round log
            </summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-300">
              {steps.map((s, i) => (
                <li key={i}>{s.narration}</li>
              ))}
            </ol>
          </details>
        </section>
      ) : (
        <section aria-label="Program your robot" className="mt-6 space-y-4">
          <h2 className="font-orbitron font-black uppercase tracking-widest text-cyan-300">
            Program round {game.round}
          </h2>
          <p className="text-sm text-slate-400">
            Pick five cards in register order. Higher priority runs first in each register.
            Damage {you.damage} means {hand.length} cards in hand
            {you.locked.some(Boolean) ? " and locked registers stay as shown" : ""}. The floor
            acts after every register: conveyors, pushers, gears, then lasers.
          </p>
          <div className="grid grid-cols-5 gap-2" role="group" aria-label="Your five registers">
            {registers.map((card, i) => (
              <button
                key={i}
                onClick={() => removeCard(i)}
                disabled={!card || Boolean(you.locked[i]) || powerDown}
                aria-label={`Register ${i + 1}: ${card ? `${CARD_LABELS[card.kind]}, priority ${card.priority}` : "empty"}${you.locked[i] ? ", locked by damage" : card ? ". Activate to remove." : ""}`}
                className="min-h-20 rounded-lg border border-cyan-800 bg-slate-900 p-2 text-center disabled:opacity-70"
              >
                <span className="block text-[10px] font-black uppercase tracking-widest text-slate-500">
                  Register {i + 1}
                  {you.locked[i] ? " locked" : ""}
                </span>
                <span className="block font-orbitron font-black text-cyan-200">
                  {card ? CARD_LABELS[card.kind] : "-"}
                </span>
                {card && <span className="block text-xs text-slate-400">{card.priority}</span>}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Your hand of program cards">
            {hand.map((card) => (
              <button
                key={card.id}
                onClick={() => placeCard(card)}
                disabled={usedIds.has(card.id) || powerDown}
                aria-label={`${CARD_LABELS[card.kind]}, priority ${card.priority}${usedIds.has(card.id) ? ", already programmed" : ""}`}
                className="min-h-16 min-w-24 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-center hover:border-cyan-400 disabled:opacity-40"
              >
                <span className="block font-orbitron font-black">{CARD_LABELS[card.kind]}</span>
                <span className="block text-xs text-slate-400">priority {card.priority}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setRegisters(you.locked.map((c) => c))}
              disabled={powerDown}
              className="rounded border border-slate-700 px-4 py-2 text-xs font-bold uppercase tracking-widest disabled:opacity-40"
            >
              Clear
            </button>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={powerDown}
                onChange={(e) => setPowerDown(e.target.checked)}
              />
              Power down this round to clear all damage
            </label>
            <button
              onClick={submit}
              disabled={!powerDown && !allFilled}
              className="rounded bg-cyan-500 px-6 py-3 font-orbitron font-black uppercase tracking-widest text-slate-950 disabled:opacity-40"
            >
              Lock in program
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
