/**
 * Robot piece shapes. Every shape points up (north) at rest so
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
    // Actual bullet: ogive (pointed-rounded) nose curving into a
    // cylindrical body with straight parallel sides, flat base,
    // no tail flare or bell shape.
    id: "arrow",
    label: "Bullet",
    clipPath:
      "polygon(50% 0%, 60% 3%, 70% 8%, 79% 15%, 86% 24%, 90% 34%, 90% 100%, 10% 100%, 10% 34%, 14% 24%, 21% 15%, 30% 8%, 40% 3%)",
    borderRadius: "50% 50% 2% 2%",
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
