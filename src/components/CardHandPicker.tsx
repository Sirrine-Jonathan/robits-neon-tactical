import React from "react";
import { Layers } from "lucide-react";
import { CARD_OPTIONS, DISABLED_CARD_TYPES, normalizeEnabledCards } from "../game/cards";
import type { CardType } from "../types";
import { CardIcon } from "./CardIcon";

/**
 * Card setup: hand size 0 = cards off, 3 or 6 = private hand
 * (default 3), plus which specific card types may be dealt.
 */
export const CardHandPicker: React.FC<{
  value: number;
  onChange: (value: number) => void;
  enabledCards?: CardType[];
  onEnabledCardsChange?: (enabled: CardType[]) => void;
}> = ({ value, onChange, enabledCards, onEnabledCardsChange }) => {
  const enabled = normalizeEnabledCards(enabledCards);
  const toggle = (type: CardType) => {
    if (!onEnabledCardsChange) return;
    onEnabledCardsChange(
      enabled.includes(type)
        ? enabled.filter((t) => t !== type)
        : normalizeEnabledCards([...enabled, type])
    );
  };
  return (
    <fieldset className="space-y-2">
      <legend className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
        <Layers size={14} aria-hidden="true" /> Cards: card hand
      </legend>
      <div className="flex items-center gap-1" role="radiogroup" aria-label="Card hand size">
        {[0, 3, 6].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={n === 0 ? "Cards off" : `${n} card${n === 1 ? "" : "s"} in queue`}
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
          : `Everyone is dealt ${value} private cards. Play any number, each taking one of your register slots, and/or trash one. Hands refill after each turn.`}
      </span>
      {value > 0 && onEnabledCardsChange && (
        <div className="grid grid-cols-2 gap-1" role="group" aria-label="Enabled cards">
          {CARD_OPTIONS.filter((option) => !DISABLED_CARD_TYPES.includes(option.id)).map((option) => {
            const checked = enabled.includes(option.id);
            return (
              <label
                key={option.id}
                className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded border px-2 py-1.5 transition-colors ${
                  checked
                    ? "border-amber-400 bg-amber-400/15 text-amber-300"
                    : "border-slate-800 bg-slate-900/40 text-slate-500"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(option.id)}
                  aria-label={`${option.label} card`}
                  className="h-4 w-4 shrink-0 accent-amber-400"
                />
                <CardIcon type={option.id} size={18} />
                <span className="text-[10px] font-black uppercase tracking-wide">
                  {option.label}
                </span>
              </label>
            );
          })}
        </div>
      )}
      {value > 0 && onEnabledCardsChange && enabled.length === 0 && (
        <span className="block text-[9px] font-bold text-rose-400" role="status">
          No card types enabled, so no cards will be dealt.
        </span>
      )}
    </fieldset>
  );
};
