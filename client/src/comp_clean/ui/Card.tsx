import React, { useRef, useState } from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'normal' | 'raised';
  enableSpotlight?: boolean;
}

export const Card: React.FC<CardProps> = ({
  variant = 'normal',
  enableSpotlight = true,
  children,
  className = '',
  onMouseMove,
  ...props
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [spotlightPos, setSpotlightPos] = useState<{ x: number; y: number; opacity: number }>({
    x: 0,
    y: 0,
    opacity: 0,
  });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (enableSpotlight && cardRef.current) {
      const rect = cardRef.current.getBoundingClientRect();
      setSpotlightPos({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        opacity: 1,
      });
    }
    onMouseMove?.(e);
  };

  const handleMouseLeave = () => {
    if (enableSpotlight) {
      setSpotlightPos((prev) => ({ ...prev, opacity: 0 }));
    }
  };

  const baseClass = variant === 'raised' ? 'glass-panel-raised' : 'glass-panel';

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`relative overflow-hidden transition-colors duration-state ease-out-custom ${baseClass} ${className}`}
      {...props}
    >
      {/* Desktop cursor-following radial spotlight */}
      {enableSpotlight && (
        <div
          className="pointer-events-none absolute -inset-px transition-opacity duration-state ease-out-custom hidden md:block"
          style={{
            opacity: spotlightPos.opacity,
            background: `radial-gradient(400px circle at ${spotlightPos.x}px ${spotlightPos.y}px, rgba(255, 255, 255, 0.04), transparent 80%)`,
          }}
        />
      )}
      <div className="relative z-10">{children}</div>
    </div>
  );
};
