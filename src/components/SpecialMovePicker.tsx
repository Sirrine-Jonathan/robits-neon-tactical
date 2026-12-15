import React from "react";
import { SpecialMove } from "../types";
import { SPECIAL_MOVE_OPTIONS } from "../game/specials";

/**
 * Host setup: choose exactly two of Shoot / Shield / Blast / Mine /
 * Laser for this
 * game. The third is unavailable in the match, keeping six actions.
 */
export function SpecialMovePicker({
  value,
  onChange,
}: {
  value: SpecialMove[];
  onChange: (next: SpecialMove[]) => void;
}) {
  const toggle = (id: SpecialMove) => {
    if (value.includes(id)) {
      if (value.length <= 2) return; // exactly two, always
      onChange(value.filter((v) => v !== id));
    } else if (value.length < 2) {
      onChange([...value, id]);
    } else {
      // Replace the earliest pick so choosing the third is one tap.
      onChange([value[1], id]);
    }
  };
  return (
    <fieldset className="space-y-2">
      <legend className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
        Special moves: choose 2 of 5
      </legend>
      <div className="grid grid-cols-1 gap-2">
        {SPECIAL_MOVE_OPTIONS.map((opt) => {
          const checked = value.includes(opt.id);
          return (
            <label
              key={opt.id}
              className={`flex items-start gap-3 p-2.5 rounded border cursor-pointer transition-all ${
                checked
                  ? "bg-fuchsia-900/20 border-fuchsia-500/40 text-fuchsia-100"
                  : "bg-slate-900/40 border-slate-800 text-slate-400"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(opt.id)}
                aria-label={`${opt.label}: ${opt.desc}`}
                className="mt-0.5 accent-fuchsia-500"
              />
              <span className="flex flex-col">
                <span className="text-[11px] font-black uppercase tracking-wider">{opt.label}</span>
                <span className="text-[10px] opacity-75">{opt.desc}</span>
              </span>
            </label>
          );
        })}
      </div>
      <p className="text-[10px] text-slate-500" aria-live="polite">
        In this game: {value.map((v) => SPECIAL_MOVE_OPTIONS.find((o) => o.id === v)?.label).join(" + ")}.
        Picking the third swaps out the first.
      </p>
    </fieldset>
  );
}
