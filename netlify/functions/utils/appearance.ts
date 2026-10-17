import { eq } from 'drizzle-orm';
import * as schema from '../../../db/schema';
import { ROBOT_COLORS, ROBOT_SHAPES, ROBOT_SYMBOLS } from '../../../constants';

/** Read only the authenticated user's preferences when creating a human robot. */
export async function getSavedRobotAppearance(db: any, userId: string) {
  const [profile] = await db.select({
    robotColor: schema.users.robotColor,
    robotShape: schema.users.robotShape,
    robotSymbol: schema.users.robotSymbol,
  }).from(schema.users).where(eq(schema.users.userId, userId)).limit(1);
  return {
    color: ROBOT_COLORS.some(c => c.name === profile?.robotColor) ? profile.robotColor : 'cyan',
    shape: ROBOT_SHAPES.includes(profile?.robotShape) ? profile.robotShape : 'default',
    symbol: ROBOT_SYMBOLS.includes(profile?.robotSymbol) ? profile.robotSymbol : 'default',
  };
}
