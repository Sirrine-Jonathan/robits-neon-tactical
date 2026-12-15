import { describe, expect, it } from "vitest";
import { CommandType } from "../types";
import { fillCommandQueue } from "./utils";

describe("fillCommandQueue", () => {
  it("fills unprogrammed slots with stay commands", () => {
    const move = { id: "move", type: CommandType.MOVE_FORWARD };

    const commands = fillCommandQueue([move]);

    expect(commands).toHaveLength(7);
    expect(commands[0]).toBe(move);
    expect(commands.slice(1).every((command) => command.type === CommandType.STAY)).toBe(true);
  });

  it("does not add commands when the queue is already full", () => {
    const commands = Array.from({ length: 7 }, (_, index) => ({
      id: `command-${index}`,
      type: CommandType.TURN_LEFT,
    }));

    expect(fillCommandQueue(commands)).toEqual(commands);
  });
});
