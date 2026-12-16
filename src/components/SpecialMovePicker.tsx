import React from "react";
import { SpecialMove } from "../types";
import { SPECIAL_MOVE_OPTIONS } from "../game/specials";

/**
 * Host setup: choose any count of specials for this game, from none
 * to all five of Shoot / Shield / Blast / Mine / Laser. The game then
 * has four to nine actions (forward, left, right, stay, plus the
 * chosen specials).
 */
export function SpecialMovePicker({
  value,
  onChange,
}: {
  value: SpecialMove[];
  onChange: (next: SpecialMove[]) => void;
}) {
  const toggle = (id: SpecialMove) => {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  };
  return (
    <fieldset className="space-y-2">
      <legend className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
        Special moves: choose any (0 to 5)
      </legend>
      <div className="grid grid-cols-1 gap-2">
        {SPECIAL_MOVE_OPTIONS.map((opt) => {
          const checked = value.includes(opt.id);
          return (
            <label
              key={opt.id}
              className={`flex min-h-[44px] items-start gap-3 p-2.5 rounded border cursor-pointer transition-all ${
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
                className="mt-0.5 h-5 w-5 shrink-0 accent-fuchsia-500"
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
        {value.length === 0
          ? "In this game: no special moves, just forward, left, right, and stay."
          : `In this game: ${value.map((v) => SPECIAL_MOVE_OPTIONS.find((o) => o.id === v)?.label).join(" + ")}.`}
      </p>
    </fieldset>
  );
}
