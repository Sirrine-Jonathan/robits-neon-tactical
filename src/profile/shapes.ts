/**
 * Ship/robot piece shapes. Every shape points up (north) at rest so
 * facing stays readable when the piece rotates on the board.
 */
export interface ShipShape {
  id: string;
  label: string;
  clipPath: string;
  borderRadius: string;
}

export const SHIP_SHAPES: ShipShape[] = [
  {
    // Stored id stays "arrow" so existing selections keep working.
    // Bullet capsule: semicircular nose, straight parallel sides
    // (x=18%/82% all the way down the body, no bell flare), then a
    // short Dart-like tail flare to a flat back.
    id: "arrow",
    label: "Bullet",
    clipPath:
      "polygon(50% 0%, 66% 4%, 78% 16%, 82% 32%, 82% 78%, 100% 100%, 0% 100%, 18% 78%, 18% 32%, 22% 16%, 34% 4%)",
    borderRadius: "50% 50% 6% 6%",
  },
  {
    id: "dart",
    label: "Dart",
    clipPath: "polygon(50% 0%, 82% 62%, 100% 100%, 50% 78%, 0% 100%, 18% 62%)",
    borderRadius: "50% 50% 10% 10%",
  },
  {
    id: "bulwark",
    label: "Bulwark",
    clipPath: "polygon(50% 0%, 92% 18%, 100% 100%, 50% 84%, 0% 100%, 8% 18%)",
    borderRadius: "46% 46% 18% 18%",
  },
];

const byId = new Map(SHIP_SHAPES.map((s) => [s.id, s]));
export const DEFAULT_SHIP_SHAPE = SHIP_SHAPES[0];

// "bullet" is the current name for the shape stored as "arrow".
const aliases: Record<string, string> = { bullet: "arrow" };

export const isShipShapeId = (id: unknown): id is string =>
  typeof id === "string" && (byId.has(id) || id in aliases);

export const getShipShape = (id: string | null | undefined): ShipShape =>
  (id && byId.get(aliases[id] ?? id)) || DEFAULT_SHIP_SHAPE;
