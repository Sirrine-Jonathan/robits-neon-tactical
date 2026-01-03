import React, { useState, useCallback } from "react";
import {
  GameState,
  Team,
  Direction,
  CommandType,
  Command,
  RobotState,
  BattleState,
  Position,
  Hazard,
} from "../../types";
import {
  GRID_SIZE,
  DIRECTIONS,
  isSamePos,
  PLAYER_MAX_COMMANDS,
  BOT_MAX_COMMANDS,
  COINS_TO_WIN,
} from "../../constants";
import { getEnemyMove } from "../../services/geminiService";
import {
  Play,
  RotateCcw,
  ArrowUp,
  RotateCw,
  Coins,
  BrickWall,
  Bot,
  User,
  Waypoints,
  MoveRight,
  RefreshCw,
  RefreshCcw,
  Triangle,
  Cpu,
  Zap,
  Droplets,
  Circle,
  Shuffle,
  Magnet,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

// --- Utility Components ---
const Accordion: React.FC<{
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}> = ({ title, children, defaultOpen = false }) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  return (
    <div className="border border-slate-800 rounded-md overflow-hidden bg-slate-900/30">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between p-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest hover:bg-slate-800/50 transition-colors"
      >
        <span className="flex items-center gap-2">
          <Cpu size={12} /> {title}
        </span>
        {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {isOpen && (
        <div className="p-2 pt-0 border-t border-slate-800/50">{children}</div>
      )}
    </div>
  );
};

// --- Utility Functions ---
const generateBoardElements = () => {
  const walls: Position[] = [];
  const coins: Position[] = [];
  const hazards: Hazard[] = [];

  const robotStarts: Position[] = [
    { x: 0, y: 0 },
    { x: GRID_SIZE - 1, y: 0 },
    { x: 0, y: GRID_SIZE - 1 },
    { x: GRID_SIZE - 1, y: GRID_SIZE - 1 },
  ];

  const occupied = (p: Position) =>
    walls.some((w) => isSamePos(w, p)) ||
    coins.some((c) => isSamePos(c, p)) ||
    hazards.some((h) => isSamePos(h.pos, p)) ||
    robotStarts.some((rs) => isSamePos(rs, p));

  for (let i = 0; i < GRID_SIZE * GRID_SIZE * 0.12; i++) {
    const pos = {
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE),
    };
    if (!occupied(pos)) walls.push(pos);
  }

  const addHazards = (
    type: Hazard["type"],
    count: number,
    extraProps?: Partial<Hazard>
  ) => {
    for (let i = 0; i < count; i++) {
      const pos = {
        x: Math.floor(Math.random() * GRID_SIZE),
        y: Math.floor(Math.random() * GRID_SIZE),
      };
      if (!occupied(pos)) hazards.push({ type, pos, ...extraProps });
    }
  };

  for (let i = 0; i < 6; i++) {
    let startPos = {
      x: Math.floor(Math.random() * (GRID_SIZE - 2)),
      y: Math.floor(Math.random() * (GRID_SIZE - 2)),
    };
    let dir = Math.floor(Math.random() * 4) as Direction;
    for (let step = 0; step < 3; step++) {
      const p = {
        x: (startPos.x + DIRECTIONS[dir].dx * step + GRID_SIZE) % GRID_SIZE,
        y: (startPos.y + DIRECTIONS[dir].dy * step + GRID_SIZE) % GRID_SIZE,
      };
      if (!occupied(p)) hazards.push({ type: "CONVEYOR", pos: p, dir });
    }
  }

  addHazards("ROTATOR", 6, { clockwise: Math.random() > 0.5 });
  addHazards("PUSHER", 6, { dir: Math.floor(Math.random() * 4) });
  addHazards("SLICK", 8);
  addHazards("SHOCK", 8);
  addHazards("SCRAMBLER", 6);
  addHazards("MAGNET", 6);

  for (let i = 0; i < 4; i++) {
    const p1 = {
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE),
    };
    const p2 = {
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE),
    };
    if (!occupied(p1) && !occupied(p2)) {
      hazards.push({ type: "WARP", pos: p1, targetPos: p2 });
      hazards.push({ type: "WARP", pos: p2, targetPos: p1 });
    }
  }

  while (coins.length < 35) {
    const pos = {
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE),
    };
    if (!occupied(pos)) coins.push(pos);
  }

  return { walls, coins, hazards };
};

const MainMenu: React.FC<{ onStart: () => void; isAuthenticated: boolean }> = ({
  onStart,
  isAuthenticated,
}) => (
  <div className="flex flex-col items-center justify-center min-h-screen relative overflow-hidden bg-[#020617]">
    <div className="scanline" />
    <h1 className="text-7xl font-orbitron font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-fuchsia-500 mb-8 tracking-tighter drop-shadow-lg text-center px-4">
      ROBITS
    </h1>
    <p className="text-xl text-cyan-200/60 font-medium mb-12 tracking-widest uppercase">
      Mobile Ready: Bottom Control Layout
    </p>
    <div className="flex gap-2">
      <button
        onClick={onStart}
        className="group relative flex items-center justify-center gap-3 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-bold py-4 px-10 rounded-sm transition-all duration-300 transform hover:scale-105 active:scale-95 neon-glow-cyan"
      >
        <Play size={24} fill="currentColor" /> SINGLE PLAYER
      </button>
      <a
        href="/arena"
        className="group relative flex items-center justify-center gap-3 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-bold py-4 px-10 rounded-sm transition-all duration-300 transform hover:scale-105 active:scale-95 neon-glow-cyan"
      >
        <Play size={24} fill="currentColor" /> ENTER ARENA
      </a>
    </div>
  </div>
);

const BattleArena: React.FC<{ onQuit: () => void }> = ({ onQuit }) => {
  const initBattle = (): BattleState => {
    const { walls, coins, hazards } = generateBoardElements();
    return {
      gridSize: GRID_SIZE,
      turn: Team.PLAYER,
      phase: "PROGRAMMING",
      isThinking: false,
      walls,
      coins,
      hazards,
      playerRobot: {
        id: "player",
        team: Team.PLAYER,
        name: "ALPHA",
        position: { x: 0, y: 0 },
        facing: Direction.SOUTH,
        coins: 0,
        currentHp: 100,
        maxHp: 100,
        color: "cyan",
      },
      enemies: [
        {
          id: "bot-1",
          team: Team.ENEMY,
          name: "SIGMA",
          position: { x: GRID_SIZE - 1, y: 0 },
          facing: Direction.SOUTH,
          coins: 0,
          currentHp: 100,
          maxHp: 100,
          color: "fuchsia",
        },
        {
          id: "bot-2",
          team: Team.ENEMY,
          name: "OMEGA",
          position: { x: 0, y: GRID_SIZE - 1 },
          facing: Direction.NORTH,
          coins: 0,
          currentHp: 100,
          maxHp: 100,
          color: "orange",
        },
        {
          id: "bot-3",
          team: Team.ENEMY,
          name: "DELTA",
          position: { x: GRID_SIZE - 1, y: GRID_SIZE - 1 },
          facing: Direction.NORTH,
          coins: 0,
          currentHp: 100,
          maxHp: 100,
          color: "purple",
        },
      ],
    };
  };

  const [battle, setBattle] = useState<BattleState>(initBattle);
  const [commandQueue, setCommandQueue] = useState<Command[]>([]);

  const addToQueue = (type: CommandType) => {
    if (commandQueue.length < PLAYER_MAX_COMMANDS) {
      setCommandQueue([
        ...commandQueue,
        { id: Math.random().toString(36), type },
      ]);
    }
  };

  const handleRobotMove = (
    robot: RobotState,
    nextPos: Position,
    coinsOnBoard: Position[]
  ) => {
    const isWall = battle.walls.some((w) => isSamePos(w, nextPos));
    const inBounds =
      nextPos.x >= 0 &&
      nextPos.x < GRID_SIZE &&
      nextPos.y >= 0 &&
      nextPos.y < GRID_SIZE;

    if (inBounds && !isWall) {
      const coinIdx = coinsOnBoard.findIndex((c) => isSamePos(c, nextPos));
      let collected = 0;
      if (coinIdx !== -1) {
        collected = 1;
        coinsOnBoard.splice(coinIdx, 1);
      }
      return { pos: nextPos, collected, coinsOnBoard };
    }
    return { pos: robot.position, collected: 0, coinsOnBoard };
  };

  const applyHazardsToRobot = (
    robot: RobotState,
    currentCoins: Position[],
    hazards: Hazard[]
  ) => {
    const hazard = hazards.find((h) => isSamePos(h.pos, robot.position));
    if (!hazard) return { robot, coins: currentCoins };

    let nextPos = { ...robot.position };
    let nextFacing = robot.facing;

    switch (hazard.type) {
      case "CONVEYOR":
        if (hazard.dir !== undefined) {
          const delta = DIRECTIONS[hazard.dir];
          nextPos = {
            x: robot.position.x + delta.dx,
            y: robot.position.y + delta.dy,
          };
        }
        break;
      case "ROTATOR":
        nextFacing = hazard.clockwise
          ? (robot.facing + 1) % 4
          : (robot.facing + 3) % 4;
        break;
      case "PUSHER":
        if (hazard.dir !== undefined) {
          const delta = DIRECTIONS[hazard.dir];
          nextPos = {
            x: robot.position.x + delta.dx,
            y: robot.position.y + delta.dy,
          };
        }
        break;
      case "WARP":
        if (hazard.targetPos) nextPos = { ...hazard.targetPos };
        break;
      case "SLICK":
        const slickDelta = DIRECTIONS[robot.facing];
        nextPos = {
          x: robot.position.x + slickDelta.dx,
          y: robot.position.y + slickDelta.dy,
        };
        break;
      case "SHOCK":
        nextFacing = Math.floor(Math.random() * 4) as Direction;
        break;
      case "SCRAMBLER":
        nextFacing = (nextFacing + Math.floor(Math.random() * 4)) % 4;
        break;
      case "MAGNET":
        const centerX = Math.floor(GRID_SIZE / 2);
        const centerY = Math.floor(GRID_SIZE / 2);
        const dx = Math.sign(centerX - robot.position.x);
        const dy = Math.sign(centerY - robot.position.y);
        nextPos = { x: robot.position.x + dx, y: robot.position.y + dy };
        break;
    }

    const result = handleRobotMove(robot, nextPos, currentCoins);
    return {
      robot: {
        ...robot,
        position: result.pos,
        facing: nextFacing,
        coins: robot.coins + result.collected,
      },
      coins: result.coinsOnBoard,
    };
  };

  const executeTurn = async () => {
    if (battle.phase !== "PROGRAMMING" || battle.turn !== Team.PLAYER) return;
    setBattle((p) => ({ ...p, phase: "EXECUTION" }));

    let pRobot = { ...battle.playerRobot };
    let enemies = [...battle.enemies];
    let currentCoins = [...battle.coins];

    setBattle((p) => ({ ...p, isThinking: true }));
    const aiSequences: Record<string, CommandType[]> = {};
    for (const enemy of enemies) {
      const res = await getEnemyMove(
        { ...battle, playerRobot: pRobot, enemies, coins: currentCoins },
        enemy.id
      );
      aiSequences[enemy.id] = res.commands;
    }
    setBattle((p) => ({ ...p, isThinking: false }));

    for (let m = 0; m < PLAYER_MAX_COMMANDS; m++) {
      const pCmd = commandQueue[m];
      if (pCmd) {
        if (pCmd.type === CommandType.TURN_LEFT)
          pRobot.facing = (pRobot.facing + 3) % 4;
        else if (pCmd.type === CommandType.TURN_RIGHT)
          pRobot.facing = (pRobot.facing + 1) % 4;
        else if (pCmd.type === CommandType.MOVE_FORWARD) {
          const delta = DIRECTIONS[pRobot.facing];
          const res = handleRobotMove(
            pRobot,
            {
              x: pRobot.position.x + delta.dx,
              y: pRobot.position.y + delta.dy,
            },
            currentCoins
          );
          pRobot.position = res.pos;
          pRobot.coins += res.collected;
          currentCoins = res.coinsOnBoard;
        }
      }
      setBattle((prev) => ({
        ...prev,
        playerRobot: { ...pRobot },
        coins: [...currentCoins],
      }));
      await new Promise((r) => setTimeout(r, 150));

      if (m < BOT_MAX_COMMANDS) {
        for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
          const enemy = enemies[eIdx];
          const eCmdType = aiSequences[enemy.id]?.[m];
          if (eCmdType) {
            if (eCmdType === CommandType.TURN_LEFT)
              enemy.facing = (enemy.facing + 3) % 4;
            else if (eCmdType === CommandType.TURN_RIGHT)
              enemy.facing = (enemy.facing + 1) % 4;
            else if (eCmdType === CommandType.MOVE_FORWARD) {
              const delta = DIRECTIONS[enemy.facing];
              const res = handleRobotMove(
                enemy,
                {
                  x: enemy.position.x + delta.dx,
                  y: enemy.position.y + delta.dy,
                },
                currentCoins
              );
              enemy.position = res.pos;
              enemy.coins += res.collected;
              currentCoins = res.coinsOnBoard;
            }
          }
          setBattle((prev) => {
            const newEnemies = [...prev.enemies];
            newEnemies[eIdx] = { ...enemy };
            return { ...prev, enemies: newEnemies, coins: [...currentCoins] };
          });
          await new Promise((r) => setTimeout(r, 150));
        }
      }
    }

    setBattle((p) => ({ ...p, phase: "ENVIRONMENT" }));
    await new Promise((r) => setTimeout(r, 500));

    const pEnvRes = applyHazardsToRobot(pRobot, currentCoins, battle.hazards);
    pRobot = pEnvRes.robot;
    currentCoins = pEnvRes.coins;

    for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
      const eEnvRes = applyHazardsToRobot(
        enemies[eIdx],
        currentCoins,
        battle.hazards
      );
      enemies[eIdx] = eEnvRes.robot;
      currentCoins = eEnvRes.coins;
    }

    setCommandQueue([]);
    setBattle((prev) => ({
      ...prev,
      playerRobot: pRobot,
      enemies: enemies,
      coins: currentCoins,
      phase: "PROGRAMMING",
      turn: Team.PLAYER,
    }));
  };

  const winningRobot = [battle.playerRobot, ...battle.enemies].find(
    (r) => r.coins >= COINS_TO_WIN
  );
  const isGameOver = !!winningRobot;

  const resetGame = () => {
    setBattle(initBattle());
    setCommandQueue([]);
  };

  const getHazardIcon = (type: Hazard["type"], dir?: Direction) => {
    const size = 11;
    switch (type) {
      case "CONVEYOR":
        return (
          <div
            className="text-cyan-500 flex flex-col items-center"
            style={{ transform: `rotate(${dir! * 90}deg)` }}
          >
            <Triangle size={size - 5} fill="currentColor" />
            <Triangle size={size - 5} fill="currentColor" />
          </div>
        );
      case "ROTATOR":
        return <RefreshCw size={size} className="text-fuchsia-500" />;
      case "PUSHER":
        return (
          <MoveRight
            size={size}
            className="text-rose-500"
            style={{ transform: `rotate(${dir! * 90}deg)` }}
          />
        );
      case "WARP":
        return <Waypoints size={size} className="text-indigo-500" />;
      case "SLICK":
        return <Droplets size={size} className="text-blue-400" />;
      case "SHOCK":
        return <Zap size={size} className="text-yellow-300" />;
      case "SCRAMBLER":
        return <Shuffle size={size} className="text-orange-400" />;
      case "MAGNET":
        return <Magnet size={size} className="text-purple-400" />;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen max-h-screen bg-[#020617] flex flex-col items-center justify-between p-2 font-rajdhani overflow-hidden">
      {/* Top Section: Information & Map */}
      <div className="w-full max-w-7xl flex-grow grid grid-cols-1 lg:grid-cols-4 gap-4 items-start overflow-hidden">
        {/* Top-Left: Hazards */}
        <div className="hidden lg:block space-y-2">
          <Accordion title="Hazard Intel" defaultOpen={true}>
            <ul className="text-[9px] space-y-1 text-slate-400">
              <li className="flex gap-2 items-center">
                <Triangle size={8} fill="#06b6d4" className="rotate-0" />{" "}
                <span>CONVEYOR: Linear shift.</span>
              </li>
              <li className="flex gap-2 items-center">
                <RefreshCw size={10} className="text-fuchsia-500" />{" "}
                <span>ROTATOR: 90&deg; spin.</span>
              </li>
              <li className="flex gap-2 items-center">
                <MoveRight size={10} className="text-rose-500" />{" "}
                <span>PUSHER: Displacement.</span>
              </li>
              <li className="flex gap-2 items-center">
                <Waypoints size={10} className="text-indigo-500" />{" "}
                <span>WARP: Teleport.</span>
              </li>
              <li className="flex gap-2 items-center">
                <Droplets size={10} className="text-blue-400" />{" "}
                <span>OIL SLICK: Slide.</span>
              </li>
              <li className="flex gap-2 items-center">
                <Zap size={10} className="text-yellow-300" />{" "}
                <span>SHOCK PAD: Scramble.</span>
              </li>
              <li className="flex gap-2 items-center">
                <Shuffle size={10} className="text-orange-400" />{" "}
                <span>SCRAMBLER: Chaos spin.</span>
              </li>
              <li className="flex gap-2 items-center">
                <Magnet size={10} className="text-purple-400" />{" "}
                <span>MAGNET: Central pull.</span>
              </li>
            </ul>
          </Accordion>
        </div>

        {/* Center: Scoreboard & Map */}
        <div className="lg:col-span-2 flex flex-col gap-1.5 h-full">
          <div className="grid grid-cols-4 gap-1 flex-shrink-0">
            <div className="bg-slate-900 border-b-2 border-cyan-500 p-1 rounded-t-md text-center">
              <div className="text-[8px] text-cyan-400 font-bold tracking-tighter uppercase leading-none mb-1">
                {battle.playerRobot.name}
              </div>
              <div className="text-base font-bold flex items-center justify-center gap-1 leading-none">
                <Coins size={10} /> {battle.playerRobot.coins}
              </div>
            </div>
            {battle.enemies.map((enemy) => (
              <div
                key={enemy.id}
                className={`bg-slate-900 border-b-2 p-1 rounded-t-md text-center`}
                style={{
                  borderBottomColor:
                    enemy.color === "fuchsia"
                      ? "#e879f9"
                      : enemy.color === "orange"
                      ? "#fb923c"
                      : "#a855f7",
                }}
              >
                <div
                  className={`text-[8px] font-bold tracking-tighter uppercase leading-none mb-1`}
                  style={{
                    color:
                      enemy.color === "fuchsia"
                        ? "#e879f9"
                        : enemy.color === "orange"
                        ? "#fb923c"
                        : "#a855f7",
                  }}
                >
                  {enemy.name}
                </div>
                <div className="text-base font-bold flex items-center justify-center gap-1 leading-none">
                  <Coins size={10} /> {enemy.coins}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-slate-900 p-1 rounded-lg border border-slate-800 shadow-2xl relative flex-grow flex items-center justify-center overflow-hidden">
            <div
              className="grid grid-cols-12 gap-0.5 w-full max-w-[500px]"
              style={{
                gridTemplateColumns: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
              }}
            >
              {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, i) => {
                const x = i % GRID_SIZE;
                const y = Math.floor(i / GRID_SIZE);
                const pos = { x, y };
                const isPlayer = isSamePos(battle.playerRobot.position, pos);
                const enemyRobot = battle.enemies.find((e) =>
                  isSamePos(e.position, pos)
                );
                const isWall = battle.walls.some((w) => isSamePos(w, pos));
                const isCoin = battle.coins.some((c) => isSamePos(c, pos));
                const hazard = battle.hazards.find((h) =>
                  isSamePos(h.pos, pos)
                );

                return (
                  <div
                    key={i}
                    className={`aspect-square rounded-sm border border-slate-800/10 bg-slate-950 flex items-center justify-center relative overflow-hidden transition-all duration-300`}
                  >
                    {isWall && (
                      <BrickWall
                        size={10}
                        className="text-slate-600 fill-slate-800/50"
                      />
                    )}
                    {isCoin && (
                      <Coins
                        size={10}
                        className="text-yellow-400 animate-pulse drop-shadow-[0_0_5px_rgba(250,204,21,0.5)]"
                      />
                    )}
                    {hazard && (
                      <div className="opacity-70 flex items-center justify-center">
                        {getHazardIcon(hazard.type, hazard.dir)}
                      </div>
                    )}
                    {isPlayer && (
                      <div
                        className="z-10 w-full h-full p-0.5 transition-all duration-200"
                        style={{
                          transform: `rotate(${
                            battle.playerRobot.facing * 90
                          }deg)`,
                        }}
                      >
                        <div className="w-full h-full bg-cyan-500 rounded-sm flex items-center justify-center shadow-[0_0_8px_rgba(6,182,212,0.9)]">
                          <ArrowUp size={16} className="text-slate-950" />
                        </div>
                      </div>
                    )}
                    {enemyRobot && (
                      <div
                        className="z-10 w-full h-full p-0.5 transition-all duration-200"
                        style={{
                          transform: `rotate(${enemyRobot.facing * 90}deg)`,
                        }}
                      >
                        <div
                          className={`w-full h-full rounded-sm flex items-center justify-center shadow-md`}
                          style={{
                            backgroundColor:
                              enemyRobot.color === "fuchsia"
                                ? "#e879f9"
                                : enemyRobot.color === "orange"
                                ? "#fb923c"
                                : "#a855f7",
                          }}
                        >
                          <Bot size={14} className="text-white" />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {isGameOver && (
              <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center z-50 rounded-lg backdrop-blur-sm">
                <h2 className="text-3xl font-orbitron font-black text-white mb-3 uppercase tracking-widest">
                  {winningRobot.name} WINS!
                </h2>
                <button
                  onClick={resetGame}
                  className="bg-cyan-500 hover:bg-cyan-400 text-black font-orbitron font-bold py-1.5 px-6 rounded-sm transition-all uppercase neon-glow-cyan transform hover:scale-105 active:scale-95 text-sm"
                >
                  REBOOT
                </button>
              </div>
            )}
          </div>
          <div className="flex justify-between items-center px-1 flex-shrink-0">
            <div
              className={`text-[8px] font-bold tracking-widest ${
                battle.phase === "ENVIRONMENT"
                  ? "text-fuchsia-400 animate-pulse"
                  : "text-slate-500"
              }`}
            >
              PHASE: {battle.phase}
            </div>
            {battle.isThinking && (
              <div className="text-[8px] text-fuchsia-400 font-bold uppercase tracking-widest animate-pulse">
                Bots Syncing...
              </div>
            )}
          </div>
        </div>

        {/* Top-Right: Robot Status */}
        <div className="hidden lg:block space-y-2">
          <div className="bg-slate-900 border border-slate-800 p-2.5 rounded-md shadow-xl">
            <h4 className="text-[9px] font-bold text-slate-500 uppercase mb-1.5 tracking-widest flex items-center gap-2 leading-none">
              <User size={10} /> FIELD STATUS
            </h4>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between border-b border-slate-800/50 pb-0.5">
                <span className="text-[9px] font-bold text-cyan-400 leading-none">
                  ALPHA
                </span>
                <span className="text-[8px] text-slate-500 leading-none">
                  [{battle.playerRobot.position.x},
                  {battle.playerRobot.position.y}]
                </span>
              </div>
              {battle.enemies.map((e) => (
                <div
                  key={e.id}
                  className="flex items-center justify-between border-b border-slate-800/50 pb-0.5"
                >
                  <span
                    className="text-[9px] font-bold uppercase leading-none"
                    style={{
                      color:
                        e.color === "fuchsia"
                          ? "#e879f9"
                          : e.color === "orange"
                          ? "#fb923c"
                          : "#a855f7",
                    }}
                  >
                    {e.name}
                  </span>
                  <span className="text-[8px] text-slate-500 leading-none">
                    [{e.position.x},{e.position.y}]
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900/20 p-2 rounded border border-slate-800/40">
            <div className="text-[8px] text-slate-600 font-bold uppercase tracking-widest mb-1">
              LOG
            </div>
            <div className="text-[9px] text-slate-400 italic leading-tight">
              Sector unstable. {battle.coins.length} coins detected.
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Dashboard: Programming Controls */}
      <div className="w-full max-w-7xl mt-2 bg-slate-900 border-t border-slate-800 p-3 rounded-t-xl shadow-[0_-10px_20px_rgba(0,0,0,0.5)]">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-center">
          {/* Progress / Info */}
          <div className="hidden lg:flex flex-col gap-1">
            <div className="text-[10px] font-black text-fuchsia-500 tracking-tighter uppercase">
              Command Buffer
            </div>
            <div className="text-[9px] text-slate-500 uppercase tracking-widest">
              Protocol: 7-Step Sequence
            </div>
          </div>

          {/* Current Queue */}
          <div className="lg:col-span-2">
            <div className="flex items-center gap-2 bg-slate-950 p-2 rounded-lg border border-slate-800 overflow-x-auto min-h-[50px]">
              {commandQueue.map((cmd) => (
                <button
                  key={cmd.id}
                  onClick={() =>
                    setCommandQueue(commandQueue.filter((c) => c.id !== cmd.id))
                  }
                  className="h-10 w-10 flex-shrink-0 bg-slate-800 hover:bg-rose-900/50 border border-slate-700 hover:border-rose-500 rounded-md flex items-center justify-center text-white transition-all transform active:scale-90"
                >
                  {cmd.type === CommandType.MOVE_FORWARD && (
                    <ArrowUp size={16} />
                  )}
                  {cmd.type === CommandType.TURN_LEFT && (
                    <RotateCcw size={16} />
                  )}
                  {cmd.type === CommandType.TURN_RIGHT && (
                    <RotateCw size={16} />
                  )}
                  {cmd.type === CommandType.STAY && <Circle size={16} />}
                </button>
              ))}
              {Array.from({
                length: PLAYER_MAX_COMMANDS - commandQueue.length,
              }).map((_, i) => (
                <div
                  key={i}
                  className="h-10 w-10 flex-shrink-0 bg-slate-900/20 border border-dashed border-slate-800 rounded-md"
                />
              ))}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-2">
            <div className="grid grid-cols-4 gap-1 flex-grow">
              <button
                disabled={
                  commandQueue.length >= PLAYER_MAX_COMMANDS ||
                  battle.phase !== "PROGRAMMING"
                }
                onClick={() => addToQueue(CommandType.TURN_LEFT)}
                className="bg-slate-800 hover:bg-slate-700 p-2 rounded text-[8px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40"
              >
                <RotateCcw size={16} /> LEFT
              </button>
              <button
                disabled={
                  commandQueue.length >= PLAYER_MAX_COMMANDS ||
                  battle.phase !== "PROGRAMMING"
                }
                onClick={() => addToQueue(CommandType.MOVE_FORWARD)}
                className="bg-slate-800 hover:bg-slate-700 p-2 rounded text-[8px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40"
              >
                <ArrowUp size={16} /> MOVE
              </button>
              <button
                disabled={
                  commandQueue.length >= PLAYER_MAX_COMMANDS ||
                  battle.phase !== "PROGRAMMING"
                }
                onClick={() => addToQueue(CommandType.TURN_RIGHT)}
                className="bg-slate-800 hover:bg-slate-700 p-2 rounded text-[8px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40"
              >
                <RotateCw size={16} /> RIGHT
              </button>
              <button
                disabled={
                  commandQueue.length >= PLAYER_MAX_COMMANDS ||
                  battle.phase !== "PROGRAMMING"
                }
                onClick={() => addToQueue(CommandType.STAY)}
                className="bg-slate-800 hover:bg-slate-700 p-2 rounded text-[8px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40"
              >
                <Circle size={16} /> STAY
              </button>
            </div>
            <button
              onClick={executeTurn}
              disabled={
                commandQueue.length < PLAYER_MAX_COMMANDS ||
                battle.phase !== "PROGRAMMING" ||
                isGameOver
              }
              className="bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-30 disabled:grayscale text-white font-black py-2 px-6 rounded-md text-xs transition-all transform hover:scale-105 active:scale-95 neon-glow-magenta"
            >
              EXECUTE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default function Main({ isAuthenticated }) {
  const [gameState, setGameState] = useState<GameState>(GameState.MENU);
  const startBattle = () => setGameState(GameState.BATTLE);

  return (
    <div className="min-h-screen text-slate-100 selection:bg-cyan-500 selection:text-white font-rajdhani bg-[#020617]">
      {gameState === GameState.MENU && (
        <MainMenu onStart={startBattle} isAuthenticated={isAuthenticated} />
      )}
      {gameState === GameState.BATTLE && (
        <BattleArena onQuit={() => setGameState(GameState.MENU)} />
      )}
    </div>
  );
}
