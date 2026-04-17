import React from 'react';
import { ROBOT_COLORS } from '../../constants';

interface RobotPreviewProps {
  color: string;
  shape: string;
  symbol: string;
  username?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
  className?: string;
  direction?: number;
  glow?: boolean;
}

const RobotPreview: React.FC<RobotPreviewProps> = ({
  color,
  shape,
  symbol,
  username = '?',
  size = 'md',
  className = '',
  direction = 0,
  glow = false,
}) => {
  const colorHex = (ROBOT_COLORS && Array.isArray(ROBOT_COLORS)) 
    ? (ROBOT_COLORS.find(c => c.name === color)?.hex || color)
    : color;

  // Helper to get a high-contrast complementary color for the indicator
  const getIndicatorColor = (hex: string) => {
    // Standard hex to RGB
    let r = 0, g = 0, b = 0;
    if (hex.startsWith('#')) {
      const h = hex.slice(1);
      if (h.length === 3) {
        r = parseInt(h[0] + h[0], 16);
        g = parseInt(h[1] + h[1], 16);
        b = parseInt(h[2] + h[2], 16);
      } else {
        r = parseInt(h.substring(0, 2), 16);
        g = parseInt(h.substring(2, 4), 16);
        b = parseInt(h.substring(4, 6), 16);
      }
    }
    
    // Simple inversion for complementary effect
    const compR = 255 - r;
    const compG = 255 - g;
    const compB = 255 - b;
    
    return `rgb(${compR}, ${compG}, ${compB})`;
  };

  const indicatorColor = getIndicatorColor(colorHex);
  
  const sizeClasses = {
    xs: 'w-4 h-4 text-[5px]',
    sm: 'w-8 h-8 text-[8px]',
    md: 'w-16 h-16 text-base',
    lg: 'w-32 h-32 text-3xl',
    xl: 'w-48 h-48 text-5xl',
    '2xl': 'w-64 h-64 text-7xl',
    'full': 'w-full h-full'
  };

  const getSymbol = () => {
    const s = (symbol && symbol !== 'default') ? symbol : (username && username.length > 0 ? username.charAt(0).toUpperCase() : '?');
    
    // Reserve Greek symbols for AI units if player has 'default' selected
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

  const getShapeStyles = () => {
    switch (shape) {
      case 'capsule':
        // Teardrop / Capsule - Clearly directional
        return {
          clipPath: 'polygon(50% 0%, 100% 40%, 90% 100%, 10% 100%, 0% 40%)',
        };
      case 'tank':
        // Tank-like - Square with clipped front corners
        return {
          clipPath: 'polygon(20% 0%, 80% 0%, 100% 20%, 100% 100%, 0% 100%, 0% 20%)',
        };
      case 'shield':
        // Shield shape - wide for symbol space, pointy front
        return {
          clipPath: 'polygon(50% 0%, 100% 80%, 80% 100%, 20% 100%, 0% 80%)',
        };
      case 'hexagon':
        // Modified Hexagon: Pointy front, wider middle, narrowed/rounded-looking rear
        return {
          clipPath: 'polygon(50% 0%, 100% 35%, 85% 85%, 65% 100%, 35% 100%, 15% 85%, 0% 35%)',
        };
      case 'default':
      default:
        // Classic "Bullet" shape - rounded-ish top, notched bottom
        return {
          clipPath: 'polygon(50% 0%, 100% 30%, 100% 100%, 50% 90%, 0% 100%, 0% 30%)',
        };
    }
  };

  const getIndicatorStyles = () => {
    switch (shape) {
      case 'capsule':
        // Capsule nose slope: 40/50 = 0.8. H = 0.4 * W
        return {
          clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)',
          width: '40%',
          height: '16%',
          top: '0%',
        };
      case 'tank':
        // Tank has flat front, indicator is a flush rectangular plate
        return {
          clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)',
          width: '40%',
          height: '10%',
          top: '0%',
        };
      case 'shield':
        // Shield nose slope: 80/50 = 1.6. H = 0.8 * W
        return {
          clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)',
          width: '40%',
          height: '32%',
          top: '0%',
        };
      case 'hexagon':
        // Hexagon nose slope: 35/50 = 0.7. H = 0.35 * W
        return {
          clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)',
          width: '40%',
          height: '14%',
          top: '0%',
        };
      case 'default':
      default:
        // Default nose slope: 30/50 = 0.6. H = 0.3 * W
        return {
          clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)',
          width: '40%',
          height: '12%',
          top: '0%',
        };
    }
  };

  const indicatorStyles = getIndicatorStyles();

  return (
    <div 
      className={`${sizeClasses[size]} ${className} flex items-center justify-center transition-all duration-300 relative`}
      style={{
        backgroundColor: colorHex,
        transform: `rotate(${direction * 90}deg)`,
        filter: glow ? `drop-shadow(0 0 8px ${colorHex}80)` : undefined,
        aspectRatio: '1/1',
        containerType: 'size',
        ...getShapeStyles(),
      }}
    >
      {/* Front direction indicator - Tailored to shape */}
      <div 
        className="absolute left-1/2 -translate-x-1/2 z-20 shadow-[0_0_5px_rgba(255,255,255,0.3)]"
        style={{ 
          backgroundColor: indicatorColor,
          ...indicatorStyles
        }}
      />
      
      <span 
        className="font-black font-orbitron text-slate-950 select-none z-10"
        style={{ 
          transform: `rotate(-${direction * 90}deg)`,
          fontSize: size === 'full' ? '32cqmin' : undefined,
          lineHeight: 1
        }}
      >
        {getSymbol()}
      </span>
    </div>
  );
};

export default RobotPreview;