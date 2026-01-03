// src/components/GameArena.tsx
import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  TransformWrapper,
  TransformComponent
} from "react-zoom-pan-pinch";
import BattleArena from './BattleArena'; // Import the actual BattleArena component

const GameArena: React.FC = () => {
  const navigate = useNavigate();

  // Function to handle quitting the arena, navigating back to the main menu/root
  const handleQuit = () => {
    navigate('/');
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white p-4">
      <h1 className="text-4xl font-orbitron text-cyan-400 mb-4">
        ROBITS ARENA
      </h1>
      {/* The BattleArena component will render the actual game.
          We wrap it with TransformWrapper for zoom/pan functionality. */}
      <div className="w-full max-w-7xl h-[80vh] bg-slate-900/30 border border-slate-800 rounded-lg shadow-xl backdrop-blur-sm overflow-hidden relative">
        <TransformWrapper
          initialScale={1}
          initialPositionX={0}
          initialPositionY={0}
          panning={{ disabled: false, velocity: true, lockAxis: false, activationKeys: ["altKey", "mouse2"] }}
          pinch={{ disabled: false }}
          wheel={{}} // Enabled scroll wheel zoom without modifier keys
          doubleClick={{ disabled: true }} // Disable double click zoom to avoid conflict with pinch zoom
          minScale={0.5}
          maxScale={5}
          limitToBounds={true}
          // These classes are placeholders; actual styling might be needed.
          wrapperClass="transform-wrapper-game-arena"
          contentClass="transform-component-game-arena"
        >
          {(utils) => (
            <>
              {/* Controls for zoom and pan */}
              <div className="absolute top-3 left-3 z-10 flex gap-2">
                <button onClick={() => utils.zoomIn()} className="px-3 py-1 bg-blue-600 hover:bg-blue-700 rounded-md text-sm">
                  Zoom In
                </button>
                <button onClick={() => utils.zoomOut()} className="px-3 py-1 bg-red-600 hover:bg-red-700 rounded-md text-sm">
                  Zoom Out
                </button>
                <button onClick={() => utils.resetTransform()} className="px-3 py-1 bg-gray-600 hover:bg-gray-700 rounded-md text-sm">
                  Reset
                </button>
                <button onClick={handleQuit} className="px-3 py-1 bg-cyan-600 hover:bg-cyan-700 rounded-md text-sm">
                  Quit
                </button>
              </div>
              <TransformComponent>
                {/* Render the actual BattleArena component inside the transformable area */}
                <BattleArena onQuit={handleQuit} />
              </TransformComponent>
            </>
          )}
        </TransformWrapper>
      </div>
    </div>
  );
};

export default GameArena;
