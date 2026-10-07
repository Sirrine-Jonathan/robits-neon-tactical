import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { HazardIcon } from "./HazardIcon";
import React from "react";

describe("HazardIcon", () => {
  it("renders a conveyor belt", () => {
    const { container } = render(
      <HazardIcon type="CONVEYOR" dir={0} pos={{ x: 0, y: 0 }} />
    );
    expect(container.querySelector(".text-emerald-400")).toBeTruthy();
    expect(container.querySelector(".animate-conveyor-scroll")).toBeTruthy();
  });

  it("renders an express conveyor belt", () => {
    const { container } = render(
      <HazardIcon type="EXPRESS_CONVEYOR" dir={1} pos={{ x: 1, y: 1 }} />
    );
    expect(container.querySelector(".text-cyan-400")).toBeTruthy();
  });

  it("renders a coin spawner with turns left", () => {
    const { getByText } = render(
      <HazardIcon
        type="COIN_SPAWNER"
        extra={{ interval: 5, nextSpawnTurn: 10 }}
        turnCount={7}
      />
    );
    expect(getByText("3")).toBeTruthy();
  });

  it("renders a rotator", () => {
    const { container } = render(<HazardIcon type="ROTATOR" />);
    // RefreshCw is the default for ROTATOR
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("renders a pusher with rotation", () => {
    const { container } = render(<HazardIcon type="PUSHER" dir={1} />);
    const svg = container.querySelector("svg");
    expect(svg?.style.transform).toContain("rotate(0deg)"); // 1*90 - 90
  });

  it("returns null for unknown hazard type", () => {
    // @ts-ignore
    const { container } = render(<HazardIcon type="UNKNOWN" />);
    expect(container.firstChild).toBeNull();
  });
});
