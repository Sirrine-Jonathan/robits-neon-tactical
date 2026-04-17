/**
 * Resolves the display symbol for a robot based on its customized symbol setting
 * and its username (for AI units or default fallbacks).
 */
export const getRobotSymbol = (symbol: string | undefined, username: string): string => {
  const s = (symbol && symbol !== 'default') 
    ? symbol 
    : (username && username.length > 0 ? username.charAt(0).toUpperCase() : '?');
  
  // Reserve Greek symbols for AI units if player has 'default' selected or no symbol
  if (symbol === 'default' || !symbol) {
    const name = username.toUpperCase();
    if (name.includes("SIGMA")) return "Σ";
    if (name.includes("OMEGA")) return "Ω";
    if (name.includes("DELTA")) return "Δ";
    if (name.includes("ALPHA")) return "α";
    if (name.includes("BETA")) return "β";
    if (name.includes("GAMMA")) return "γ";
  }
  return s;
};
