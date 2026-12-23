import React from "react";
import { Layers } from "lucide-react";

/**
 * Card hand size setup: 0 = cards off, 1-5 = private hand dealt to
 * every player (default 3). One card action per turn: play one
 * card in a program slot, or trash one instead.
 */
export const CardHandPicker: React.FC<{
  value: number;
  onChange: (value: number) => void;
}> = ({ value, onChange }) => (
  <fieldset className="space-y-2">
    <legend className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
      <Layers size={14} aria-hidden="true" /> Cards: private hand
    </legend>
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Card hand size">
      {[0, 1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={n === 0 ? "Cards off" : `${n} card${n === 1 ? "" : "s"} in hand`}
          onClick={() => onChange(n)}
          className={`flex-1 rounded border px-2 py-2 text-xs font-black uppercase tracking-widest transition-colors ${
            value === n
              ? "border-amber-400 bg-amber-400/20 text-amber-300"
              : "border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-500"
          }`}
        >
          {n === 0 ? "Off" : n}
        </button>
      ))}
    </div>
    <span className="block text-[9px] text-slate-500">
      {value === 0
        ? "No cards this game."
        : `Everyone is dealt ${value} private card${value === 1 ? "" : "s"} (Double Forward, U-Turn, Sidestep Left/Right, Backstep). One card action per turn: play one in a program slot, or trash one instead. Hands refill after each turn; nobody sees anyone else's cards.`}
    </span>
  </fieldset>
);
