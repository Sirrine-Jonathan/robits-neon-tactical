import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("../../analytics", () => ({ track: vi.fn() }));

import SoundSettings from "../SoundSettings";
import { soundMuted, soundVolume } from "../../game/sounds";

describe("SoundSettings", () => {
  beforeEach(() => localStorage.clear());

  it("shows the reduced default volume and persists slider changes", () => {
    render(<SoundSettings />);
    const slider = screen.getByLabelText("Sound Volume") as HTMLInputElement;
    expect(slider.value).toBe("35");
    fireEvent.change(slider, { target: { value: "60" } });
    expect(soundVolume()).toBe(0.6);
  });

  it("mute toggle persists and disables the volume controls", () => {
    render(<SoundSettings />);
    const toggle = screen.getByLabelText("Mute sounds") as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(soundMuted()).toBe(true);
    expect((screen.getByLabelText("Sound Volume") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Preview sound" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
