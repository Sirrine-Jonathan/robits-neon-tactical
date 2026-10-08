import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { Log } from "../Log";

describe("Log", () => {
  it("shows event timing, affected robot, and resulting position", () => {
    render(
      <Log
        battle={{} as any}
        history={[
          {
            turnNumber: 1,
            movesData: [],
            executionLog: [
              {
                reason: "Magnet Pull",
                phase: "AFTER_ROBOT_SEQUENCE",
                commandType: "MAGNET",
                activePlayerId: "p1",
                robots: [
                  {
                    id: "p1",
                    name: "Alpha",
                    position: { x: 3, y: 4 },
                  },
                ],
                coins: [],
              },
            ],
          },
        ]}
      />
    );

    expect(screen.getByText("After robot sequence:")).toBeTruthy();
    expect(screen.getByText(/Alpha: Magnet Pull · at \[3,4\]/)).toBeTruthy();
  });
});
