import React, { useState, useEffect } from 'react';
import { ShieldCheck, X } from 'lucide-react';

export const CookieBanner: React.FC = () => {
  const [dismissed, setDismissed] = useState<boolean>(true);

  useEffect(() => {
    const isDismissed = localStorage.getItem('directtransfer-privacy-notice-dismissed');
    if (!isDismissed) {
      setDismissed(false);
    }
  }, []);

  const handleDismiss = () => {
    localStorage.setItem('directtransfer-privacy-notice-dismissed', 'true');
    setDismissed(true);
  };

  if (dismissed) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-50 animate-enter">
      <div className="p-4 rounded-xl bg-surface-raised border border-border-strong shadow-elevation-lg backdrop-blur-xl flex items-start gap-3 text-xs">
        <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
        <div className="space-y-1 flex-1">
          <p className="font-semibold text-text-1">Zero Tracking & Privacy Commitment</p>
          <p className="text-text-3 leading-relaxed">
            DirectTransfer uses zero tracking cookies and never stores your files on server disks. We use local storage only to remember your preferences (such as audio and theme).
          </p>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="p-1 rounded-md text-text-3 hover:text-text-1 hover:bg-surface border border-transparent transition-colors cursor-pointer"
          title="Dismiss"
          aria-label="Dismiss privacy notice"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
