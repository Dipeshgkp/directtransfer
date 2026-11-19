export function DirectTransferLogo({ className = "h-8" }: { className?: string }) {
  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      {/* Transparent Rounded-Square Transfer Loop Icon */}
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-8 w-8 shrink-0"
        aria-hidden="true"
      >
        {/* Top-left to top-right arrow */}
        <path
          d="M7 26V14C7 10.6863 9.68629 8 13 8H31L26.5 3.5"
          stroke="#10b981"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Bottom-right to bottom-left arrow */}
        <path
          d="M33 14V26C33 29.3137 30.3137 32 27 32H9L13.5 36.5"
          stroke="#10b981"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Center two vertical P2P bars */}
        <rect x="15" y="15.5" width="3.4" height="9" rx="1.7" fill="#10b981" />
        <rect x="21.6" y="15.5" width="3.4" height="9" rx="1.7" fill="#10b981" />
      </svg>

      {/* Two-Tone Wordmark */}
      <span className="text-xl tracking-tight leading-none font-sans">
        <strong className="font-bold text-[#10b981]" style={{ color: '#10b981' }}>direct</strong>
        <span className="font-medium text-slate-900 dark:text-white">transfer</span>
      </span>
    </div>
  );
}
