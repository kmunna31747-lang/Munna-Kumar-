import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false }) => {
  return (
    <div className="flex items-center gap-3 select-none">
      <svg
        width={compact ? 36 : 52}
        height={compact ? 36 : 52}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="mbFlameGrad" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFB03A" />
            <stop offset="52%" stopColor="#F58220" />
            <stop offset="100%" stopColor="#C83E1B" />
          </linearGradient>
        </defs>
        {/* Angular tactical shield frame */}
        <polygon
          points="32,3 58,15 53,48 32,61 11,48 6,15"
          fill="#111620"
          stroke="url(#mbFlameGrad)"
          strokeWidth="2.6"
        />
        {/* Inner flame chevron inspired by Indian chakra & tactical emblem */}
        <path
          d="M32 13L45 26L39 26L45 38L32 51L19 38L25 26L19 26L32 13Z"
          fill="url(#mbFlameGrad)"
        />
        <polygon points="32,23 38,34 32,43 26,34" fill="#111620" />
        <circle cx="32" cy="33" r="3.2" fill="#F4F2ED" />
      </svg>

      <div className="flex flex-col leading-none">
        <div
          className={`font-display font-extrabold tracking-wide text-[#F4F2ED] whitespace-nowrap ${
            compact ? 'text-xl' : 'text-4xl sm:text-5xl'
          }`}
          style={{ textShadow: '0 2px 14px rgba(0,0,0,0.65)' }}
        >
          MB FIRE <span className="text-[#F58220]">INDIA</span>
        </div>
        {!compact && (
          <div className="mt-1 text-xs tracking-widest text-[#D6D0C4] font-medium uppercase">
            3D Tactical Battle Royale · Offline AI Arena
          </div>
        )}
      </div>
    </div>
  );
};
