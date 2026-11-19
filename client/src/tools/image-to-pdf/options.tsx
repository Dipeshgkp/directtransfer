import React from 'react';
import { Sliders, FileText, Compass, Maximize } from 'lucide-react';

export type PageSizeOption = 'a4' | 'letter' | 'fit';
export type OrientationOption = 'auto' | 'portrait' | 'landscape';
export type MarginOption = 'none' | 'small' | 'big';

export interface ImageToPdfOptions {
  pageSize: PageSizeOption;
  orientation: OrientationOption;
  margin: MarginOption;
}

export interface ImageToPdfOptionsProps {
  options: ImageToPdfOptions;
  onChange: (options: ImageToPdfOptions) => void;
  disabled?: boolean;
}

export const ImageToPdfOptionsPanel: React.FC<ImageToPdfOptionsProps> = ({
  options,
  onChange,
  disabled = false,
}) => {
  return (
    <div className="p-6 rounded-2xl bg-surface border border-border-subtle space-y-5">
      <h3 className="text-sm font-semibold text-text-1 flex items-center gap-2">
        <Sliders className="w-4 h-4 text-emerald-400" />
        PDF Page Layout Options
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Page Size */}
        <div>
          <label className="text-xs font-medium text-text-2 mb-2 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-text-3" />
            Page Size
          </label>
          <div className="grid grid-cols-3 gap-1 bg-bg-1 p-1 rounded-xl border border-border-subtle">
            {[
              { id: 'a4' as PageSizeOption, label: 'A4' },
              { id: 'letter' as PageSizeOption, label: 'Letter' },
              { id: 'fit' as PageSizeOption, label: 'Fit' },
            ].map((size) => (
              <button
                key={size.id}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ ...options, pageSize: size.id })}
                className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  options.pageSize === size.id
                    ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                    : 'text-text-3 hover:text-text-1'
                }`}
              >
                {size.label}
              </button>
            ))}
          </div>
        </div>

        {/* Orientation */}
        <div>
          <label className="text-xs font-medium text-text-2 mb-2 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-text-3" />
            Orientation
          </label>
          <div className="grid grid-cols-3 gap-1 bg-bg-1 p-1 rounded-xl border border-border-subtle">
            {[
              { id: 'auto' as OrientationOption, label: 'Auto' },
              { id: 'portrait' as OrientationOption, label: 'Portrait' },
              { id: 'landscape' as OrientationOption, label: 'Landscape' },
            ].map((orient) => (
              <button
                key={orient.id}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ ...options, orientation: orient.id })}
                className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  options.orientation === orient.id
                    ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                    : 'text-text-3 hover:text-text-1'
                }`}
              >
                {orient.label}
              </button>
            ))}
          </div>
        </div>

        {/* Margins */}
        <div>
          <label className="text-xs font-medium text-text-2 mb-2 flex items-center gap-1.5">
            <Maximize className="w-3.5 h-3.5 text-text-3" />
            Margins
          </label>
          <div className="grid grid-cols-3 gap-1 bg-bg-1 p-1 rounded-xl border border-border-subtle">
            {[
              { id: 'none' as MarginOption, label: 'None' },
              { id: 'small' as MarginOption, label: 'Small' },
              { id: 'big' as MarginOption, label: 'Large' },
            ].map((margin) => (
              <button
                key={margin.id}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ ...options, margin: margin.id })}
                className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  options.margin === margin.id
                    ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                    : 'text-text-3 hover:text-text-1'
                }`}
              >
                {margin.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
