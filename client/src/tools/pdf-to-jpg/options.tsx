import React from 'react';
import { Sliders, Image, FileText } from 'lucide-react';

export type ImageFormat = 'jpeg' | 'png';
export type DpiOption = 72 | 150 | 300;

export interface PdfToJpgOptions {
  dpi: DpiOption;
  format: ImageFormat;
  quality: number; // 0.1 to 1.0 (default 0.92 for JPG)
  pageRangeMode: 'all' | 'custom';
  customRange: string; // e.g. "1-3, 5"
}

export interface PdfToJpgOptionsProps {
  options: PdfToJpgOptions;
  onChange: (options: PdfToJpgOptions) => void;
  totalPages?: number;
  disabled?: boolean;
}

export const PdfToJpgOptionsPanel: React.FC<PdfToJpgOptionsProps> = ({
  options,
  onChange,
  totalPages,
  disabled = false,
}) => {
  return (
    <div className="p-6 rounded-2xl bg-surface border border-border-subtle space-y-5">
      <h3 className="text-sm font-semibold text-text-1 flex items-center gap-2">
        <Sliders className="w-4 h-4 text-emerald-400" />
        Image Output Settings
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* DPI / Resolution */}
        <div>
          <label className="text-xs font-medium text-text-2 mb-2 flex items-center gap-1.5">
            <Image className="w-3.5 h-3.5 text-text-3" />
            Resolution (DPI)
          </label>
          <div className="grid grid-cols-3 gap-1 bg-bg-1 p-1 rounded-xl border border-border-subtle">
            {[
              { dpi: 72 as DpiOption, label: '72 (Web)' },
              { dpi: 150 as DpiOption, label: '150 (Med)' },
              { dpi: 300 as DpiOption, label: '300 (HD)' },
            ].map((item) => (
              <button
                key={item.dpi}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ ...options, dpi: item.dpi })}
                className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  options.dpi === item.dpi
                    ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                    : 'text-text-3 hover:text-text-1'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Output Format */}
        <div>
          <label className="text-xs font-medium text-text-2 mb-2 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-text-3" />
            Image Format
          </label>
          <div className="grid grid-cols-2 gap-1 bg-bg-1 p-1 rounded-xl border border-border-subtle">
            {[
              { format: 'jpeg' as ImageFormat, label: 'JPG (92%)' },
              { format: 'png' as ImageFormat, label: 'PNG (Lossless)' },
            ].map((item) => (
              <button
                key={item.format}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ ...options, format: item.format })}
                className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  options.format === item.format
                    ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                    : 'text-text-3 hover:text-text-1'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Page Range */}
        <div>
          <label className="text-xs font-medium text-text-2 mb-2 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-text-3" />
            Pages to Convert {totalPages ? `(Total: ${totalPages})` : ''}
          </label>
          <div className="grid grid-cols-2 gap-1 bg-bg-1 p-1 rounded-xl border border-border-subtle">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...options, pageRangeMode: 'all' })}
              className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                options.pageRangeMode === 'all'
                  ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                  : 'text-text-3 hover:text-text-1'
              }`}
            >
              All Pages
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...options, pageRangeMode: 'custom' })}
              className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                options.pageRangeMode === 'custom'
                  ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                  : 'text-text-3 hover:text-text-1'
              }`}
            >
              Range
            </button>
          </div>
        </div>
      </div>

      {options.pageRangeMode === 'custom' && (
        <div className="pt-2">
          <label className="text-xs font-medium text-text-2 block mb-1">
            Specify page numbers and/or ranges (e.g. 1-3, 5, 8-10):
          </label>
          <input
            type="text"
            disabled={disabled}
            value={options.customRange}
            onChange={(e) => onChange({ ...options, customRange: e.target.value })}
            placeholder="1-3, 5"
            className="w-full px-3 py-2 text-xs bg-bg-1 border border-border-strong focus:border-emerald-500 rounded-xl text-text-1 placeholder:text-text-muted outline-none transition-colors"
          />
        </div>
      )}
    </div>
  );
};
