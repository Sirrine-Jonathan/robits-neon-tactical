import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ThemePicker } from "../ThemePicker";
import { THEMES, THEME_STORAGE_KEY } from "../../theme";

describe("ThemePicker (in-game Menu accordion content)", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });

  it("offers all 8 themes, applies immediately, and persists per device", () => {
    render(<ThemePicker surface="game_menu" compact />);
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(8);
    expect(THEMES).toHaveLength(8);
    for (const theme of THEMES) {
      expect(screen.getByText(theme.name)).toBeTruthy();
    }
    const verdant = radios[THEMES.findIndex((t) => t.id === "verdant")];
    fireEvent.click(verdant);
    expect(document.documentElement.dataset.theme).toBe("verdant");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("verdant");
    expect((verdant as HTMLInputElement).checked).toBe(true);

    const daylight = radios[THEMES.findIndex((t) => t.id === "daylight")];
    fireEvent.click(daylight);
    expect(document.documentElement.dataset.theme).toBe("daylight");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("daylight");
  });

  it("starts from the stored theme", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "solar");
    render(<ThemePicker surface="game_menu" compact />);
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios[THEMES.findIndex((t) => t.id === "solar")].checked).toBe(true);
  });
});
