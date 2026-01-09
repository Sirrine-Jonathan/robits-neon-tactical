// src/components/HazardInfoItem.tsx
import React from "react";

interface HazardInfoItemProps {
  icon: React.ReactNode;
  iconBgColor?: string; // e.g., "bg-slate-950"
  iconBorderColor?: string; // e.g., "border-slate-700"
  iconTextColor?: string; // e.g., "text-slate-500"
  title: string;
  description: string;
}

const HazardInfoItem: React.FC<HazardInfoItemProps> = ({
  icon,
  iconBgColor = "bg-slate-950", // Default value
  iconBorderColor = "border-slate-700", // Default value
  iconTextColor = "text-slate-500", // Default value
  title,
  description,
}) => {
  return (
    <div className="flex gap-3">
      <div
        className={`flex-shrink-0 w-8 h-8 ${iconBgColor} rounded border ${iconBorderColor} flex items-center justify-center ${iconTextColor} overflow-hidden`}
      >
        {icon}
      </div>
      <div>
        <p className="text-xs font-bold text-slate-200 uppercase">{title}</p>
        <p className="text-xs text-slate-300 leading-tight">{description}</p>
      </div>
    </div>
  );
};

export default HazardInfoItem;
