import React from "react";
import { SpecialMove } from "../types";
import { SPECIAL_MOVE_OPTIONS } from "../game/specials";


/** 3x3 mini board animation of the special's board effect. */
function SpecialPreview({ id }: { id: SpecialMove }) {
  const cell = "relative flex h-7 w-7 items-center justify-center rounded-[2px] bg-slate-800/80";
  const robot = <span className="h-3.5 w-3.5 bg-cyan-400" style={{ clipPath: "polygon(50% 0%, 78% 34%, 78% 100%, 22% 100%, 22% 34%)" }} />;
  return (
    <span aria-hidden="true" className="mx-auto grid w-fit grid-cols-3 gap-0.5" data-testid={`special-preview-${id}`}>
      {Array.from({ length: 9 }, (_, i) => {
        const center = i === 4, above = i === 1, top = i === 1;
        return (
          <span key={i} className={cell}>
            {center && robot}
            {id === "SHOOT" && above && <span className="special-preview-bullet h-3 w-1.5 rounded-t-full bg-amber-300" />}
            {id === "LASER" && above && <span className="special-preview-laser h-full w-1 rounded bg-red-400" />}
            {id === "SHIELD" && center && <span className="special-preview-shield absolute inset-0.5 rounded border-2 border-cyan-300" />}
            {id === "MINE" && center && <span className="special-preview-mine absolute bottom-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-red-500" />}
            {id === "BLAST" && !center && <span className="special-preview-blast absolute inset-0 rounded-[2px] bg-orange-400/70" />}
          </span>
        );
      })}
    </span>
  );
}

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
              className={`flex min-h-[44px] flex-col gap-2 p-2.5 rounded border cursor-pointer transition-all ${
                checked
                  ? "bg-fuchsia-900/20 border-fuchsia-500/40 text-fuchsia-100"
                  : "bg-slate-900/40 border-slate-800 text-slate-400"
              }`}
            >
              <SpecialPreview id={opt.id} />
              <span className="flex items-start gap-3">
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
