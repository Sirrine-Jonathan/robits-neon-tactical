/**
 * Resolves the display symbol for a robot based on its customized symbol setting
 * and its username (for AI units or default fallbacks).
 */
export const getRobotSymbol = (symbol: string | undefined, username: string = ''): string => {
  const s = (symbol && symbol !== 'default')
    ? symbol
    : (username && username.length > 0 ? username.charAt(0).toUpperCase() : '?');

  // Reserve Greek symbols for AI units if player has 'default' selected or no symbol
  if (symbol === 'default' || !symbol) {
    const name = username.toUpperCase();
    if (name === "SIGMA") return "Σ";
    if (name === "OMEGA") return "Ω";
    if (name === "DELTA") return "Δ";
    if (name === "ALPHA") return "α";
  }
  return s;
};

/** Keep legacy robots' silhouette; custom chassis share profile-preview geometry. */
export const getRobotShapeStyle = (shape?: string) => {
  const paths: Record<string, string> = {
    capsule: 'polygon(50% 0%, 100% 40%, 90% 100%, 10% 100%, 0% 40%)',
    tank: 'polygon(20% 0%, 80% 0%, 100% 20%, 100% 100%, 0% 100%, 0% 20%)',
    shield: 'polygon(50% 0%, 100% 80%, 80% 100%, 20% 100%, 0% 80%)',
    hexagon: 'polygon(50% 0%, 100% 35%, 85% 85%, 65% 100%, 35% 100%, 15% 85%, 0% 35%)',
  };
  return Object.prototype.hasOwnProperty.call(paths, shape || '')
    ? { borderRadius: '0', clipPath: paths[shape!] }
    : { borderRadius: '40% 40% 8% 8%', clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 50% 92%, 0% 100%)' };
};
