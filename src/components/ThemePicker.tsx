import React, { useState } from "react";
import { THEMES, getStoredTheme, setTheme, type ThemeId } from "../theme";
import { track } from "../analytics";

/**
 * All 8 themes as a radio group. Per-device: setTheme persists to
 * localStorage and applies immediately via [data-theme] on <html>.
 * Used in Profile settings and in the in-game Menu accordion.
 */
export const ThemePicker: React.FC<{ surface: string; compact?: boolean }> = ({ surface, compact = false }) => {
  const [theme, setThemeState] = useState<ThemeId>(() => getStoredTheme());
  return (
    <fieldset>
      <legend className="sr-only">Color theme</legend>
      <div className={`grid grid-cols-1 ${compact ? "" : "sm:grid-cols-2"} gap-3`} role="radiogroup" aria-label="Color theme">
        {THEMES.map((option) => (
          <label
            key={option.id}
            className={`flex items-start gap-3 ${compact ? "p-3" : "p-4"} min-h-[44px] bg-slate-950/50 border rounded-lg cursor-pointer transition-colors ${
              theme === option.id
                ? "border-cyan-400 ring-1 ring-cyan-400"
                : "border-slate-800 hover:border-slate-600"
            }`}
          >
            <input
              type="radio"
              name={`robits-theme-${surface}`}
              value={option.id}
              checked={theme === option.id}
              onChange={() => {
                track("settings_changed", { setting: "theme", theme: option.id, theme_mode: option.mode, surface });
                setThemeState(option.id);
                setTheme(option.id);
              }}
              className="mt-1 shrink-0 accent-cyan-500"
            />
            <span className="space-y-1 min-w-0">
              <span className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-200">{option.name}</span>
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  {option.mode}
                </span>
              </span>
              <span className="flex gap-1" aria-hidden="true">
                {option.swatches.map((swatch) => (
                  <span
                    key={swatch}
                    className="h-4 w-4 rounded-sm border border-slate-700"
                    style={{ backgroundColor: swatch }}
                  />
                ))}
              </span>
              <span className="block text-xs text-slate-400">{option.description}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-400">
        Palettes only: layout stays the same. Saved on this device.
      </p>
    </fieldset>
  );
};
