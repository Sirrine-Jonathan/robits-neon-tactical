import React from "react";
import { Check } from "lucide-react";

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

/**
 * Hazard protocol selection as a tappable card list, same pattern as
 * the special-move picker: the whole card toggles, the selected
 * state is unmistakable (border, tint, check badge, "On"/"Off"
 * text), and every card is at least a 44px touch target.
 */
export function HazardPicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const toggle = (id: string) => {
    if (id === "COIN_SPAWNER") return;
    onChange(value.includes(id) ? value.filter((h) => h !== id) : [...value, id]);
  };
  return (
    <div className="grid grid-cols-1 gap-2" role="group" aria-label="Hazard protocols">
      {HAZARD_OPTIONS.map((h) => {
        const checked = value.includes(h.id);
        const required = h.id === "COIN_SPAWNER";
        return (
          <label
            key={h.id}
            className={`flex min-h-[44px] items-center gap-3 rounded border p-3 transition-all ${
              required ? "cursor-not-allowed" : "cursor-pointer"
            } ${
              checked
                ? "border-cyan-400 bg-cyan-900/30 text-cyan-100 shadow-[0_0_0_1px_rgba(34,211,238,0.5)]"
                : "border-slate-800 bg-slate-900/40 text-slate-400"
            }`}
          >
            <input
              type="checkbox"
              checked={checked}
              disabled={required}
              onChange={() => toggle(h.id)}
              aria-label={`${h.label}: ${h.desc}${required ? " (required)" : ""}`}
              className="h-5 w-5 shrink-0 accent-cyan-500"
            />
            <span className="flex flex-1 flex-col">
              <span className="text-[11px] font-black uppercase tracking-wider">{h.label}</span>
              <span className="text-[10px] opacity-75">{h.desc}</span>
            </span>
            <span
              aria-hidden="true"
              className={`flex items-center gap-1 rounded px-2 py-1 text-[9px] font-black uppercase tracking-widest ${
                checked ? "bg-cyan-500 text-slate-950" : "bg-slate-800 text-slate-400"
              }`}
            >
              {checked && <Check size={11} strokeWidth={3.5} />}
              {checked ? "On" : "Off"}
            </span>
          </label>
        );
      })}
    </div>
  );
}
