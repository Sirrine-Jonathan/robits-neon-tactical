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
    id: "arrow",
    label: "Arrow",
    clipPath: "polygon(50% 0%, 100% 100%, 50% 84%, 0% 100%)",
    borderRadius: "40% 40% 8% 8%",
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
    clipPath: "polygon(50% 0%, 92% 18%, 100% 72%, 50% 100%, 0% 72%, 8% 18%)",
    borderRadius: "46% 46% 18% 18%",
  },
];

const byId = new Map(SHIP_SHAPES.map((s) => [s.id, s]));
export const DEFAULT_SHIP_SHAPE = SHIP_SHAPES[0];

export const isShipShapeId = (id: unknown): id is string =>
  typeof id === "string" && byId.has(id);

export const getShipShape = (id: string | null | undefined): ShipShape =>
  (id && byId.get(id)) || DEFAULT_SHIP_SHAPE;
