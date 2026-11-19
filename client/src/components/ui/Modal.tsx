import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl';
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  badge,
  children,
  maxWidth = 'lg',
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const maxWidthClass = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '4xl': 'max-w-4xl',
  }[maxWidth];

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartY.current !== null) {
      const deltaY = e.changedTouches[0].clientY - touchStartY.current;
      if (deltaY > 90) {
        // Swipe down threshold exceeded
        onClose();
      }
    }
    touchStartY.current = null;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex flex-col md:items-center md:justify-center p-0 md:p-6 bg-black/75 backdrop-blur-md animate-fade-in overscroll-contain"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidthClass} mt-auto md:mt-0 flex flex-col glass-panel-raised rounded-t-[28px] md:rounded-[28px] max-h-[88dvh] md:max-h-[90vh] shadow-elevation-lg border border-border-strong overflow-hidden transition-all duration-state ease-out-custom`}
      >
        {/* Mobile Drag Handle */}
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="flex md:hidden flex-col items-center justify-center pt-3 pb-1 cursor-grab active:cursor-grabbing"
        >
          <div className="w-10 h-1 rounded-full bg-border-strong" />
        </div>

        {/* Modal Header */}
        {(title || subtitle) && (
          <div className="flex items-center justify-between px-5 md:px-6 py-3.5 md:py-4 border-b border-border-subtle bg-surface-overlay/40">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-text-1 tracking-tight">{title}</h3>
                {badge}
              </div>
              {subtitle && <p className="text-xs text-text-3 mt-0.5">{subtitle}</p>}
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-md text-text-3 hover:text-text-1 hover:bg-slate-100 dark:hover:bg-surface-raised transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 md:p-6 custom-scrollbar pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] md:pb-6">
          {children}
        </div>
      </div>
    </div>
  );
};
