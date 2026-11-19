import React, { useRef, useEffect } from 'react';

export interface OtpInputProps {
  value: string;
  onChange: (val: string) => void;
  length?: number;
  disabled?: boolean;
  isSuccess?: boolean;
  onComplete?: (code: string) => void;
}

export const OtpInput: React.FC<OtpInputProps> = ({
  value,
  onChange,
  length = 6,
  disabled,
  isSuccess,
  onComplete,
}) => {
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Split string into array of characters padded to length
  const digits = Array.from({ length }, (_, i) => value[i] || '');

  useEffect(() => {
    // Focus first input on mount if empty and not disabled without scrolling window
    if (!value && !disabled && inputRefs.current[0]) {
      inputRefs.current[0].focus({ preventScroll: true });
    }
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
    const rawChar = e.target.value.slice(-1);
    const newDigits = [...digits];

    if (/^[0-9a-zA-Z]$/.test(rawChar)) {
      newDigits[index] = rawChar.toUpperCase();
      const updatedStr = newDigits.join('');
      onChange(updatedStr);

      if (index < length - 1) {
        inputRefs.current[index + 1]?.focus({ preventScroll: true });
      }

      if (updatedStr.length === length) {
        onComplete?.(updatedStr);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const newDigits = [...digits];
      if (digits[index]) {
        newDigits[index] = '';
        onChange(newDigits.join(''));
      } else if (index > 0) {
        newDigits[index - 1] = '';
        onChange(newDigits.join(''));
        inputRefs.current[index - 1]?.focus({ preventScroll: true });
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus({ preventScroll: true });
    } else if (e.key === 'ArrowRight' && index < length - 1) {
      inputRefs.current[index + 1]?.focus({ preventScroll: true });
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').trim().replace(/[^0-9a-zA-Z]/g, '').slice(0, length);
    if (pasted) {
      onChange(pasted.toUpperCase());
      const nextIndex = Math.min(pasted.length, length - 1);
      inputRefs.current[nextIndex]?.focus({ preventScroll: true });
      if (pasted.length === length) {
        onComplete?.(pasted.toUpperCase());
      }
    }
  };

  return (
    <div className="flex items-center justify-center gap-2 sm:gap-3 w-full max-w-sm mx-auto">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputRefs.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={1}
          value={digit}
          disabled={disabled}
          onChange={(e) => handleChange(e, idx)}
          onKeyDown={(e) => handleKeyDown(e, idx)}
          onPaste={handlePaste}
          className={`w-11 sm:w-13 h-14 sm:h-16 text-center font-mono text-xl sm:text-2xl font-bold rounded-md bg-surface-raised border transition-all duration-hover ease-out-custom outline-none select-none ${
            isSuccess
              ? 'border-emerald-500 bg-emerald-500/10 text-emerald-300 shadow-[0_0_15px_rgba(16,185,129,0.3)]'
              : digit
              ? 'border-cyan-400 text-text-1 shadow-elevation-sm'
              : 'border-border-strong text-text-muted focus:border-cyan-400 focus:shadow-[0_0_15px_rgba(6,182,212,0.25)]'
          } disabled:opacity-40`}
        />
      ))}
    </div>
  );
};
