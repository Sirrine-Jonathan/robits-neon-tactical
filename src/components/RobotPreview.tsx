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
  
  const sizeClasses = {
    xs: 'w-4 h-4 text-[8px]',
    sm: 'w-8 h-8 text-[10px]',
    md: 'w-16 h-16 text-xs',
    lg: 'w-32 h-32 text-xl',
    xl: 'w-48 h-48 text-3xl',
    '2xl': 'w-64 h-64 text-5xl',
    'full': 'w-full h-full text-xl sm:text-2xl md:text-4xl'
  };

  const getSymbol = () => {
    if (symbol && symbol !== 'default') return symbol;
    if (username && username.length > 0) return username.charAt(0).toUpperCase();
    return '?';
  };

  const getShapeStyles = () => {
    switch (shape) {
      case 'circle':
        return { borderRadius: '50%' };
      case 'square':
        return { borderRadius: '15%' };
      case 'triangle':
        return {
          clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)',
          borderRadius: '0',
        };
      case 'hexagon':
        return {
          clipPath: 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)',
          borderRadius: '0',
        };
      case 'default':
      default:
        return {
          borderRadius: "50% 50% 15% 15%",
          clipPath: "polygon(0% 0%, 100% 0%, 100% 100%, 50% 90%, 0% 100%)",
        };
    }
  };

  return (
    <div 
      className={`${sizeClasses[size]} ${className} flex items-center justify-center transition-all duration-300 relative`}
      style={{
        backgroundColor: colorHex,
        transform: `rotate(${direction * 90}deg)`,
        filter: glow ? `drop-shadow(0 0 8px ${colorHex}80)` : undefined,
        ...getShapeStyles(),
      }}
    >
      <span 
        className="font-black font-orbitron text-slate-950 select-none"
        style={{ transform: `rotate(-${direction * 90}deg)` }}
      >
        {getSymbol()}
      </span>
    </div>
  );
};

export default RobotPreview;
