/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/*.{js,ts,jsx,tsx}",
    "./src/comp_clean/**/*.{js,ts,jsx,tsx}",
    "./src/tools/**/*.{js,ts,jsx,tsx}",
    "./src/lib/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: {
          0: 'var(--bg-0)',
          1: 'var(--bg-1)',
        },
        surface: {
          DEFAULT: 'var(--surface)',
          raised: 'var(--surface-raised)',
          overlay: 'var(--surface-overlay)',
        },
        border: {
          subtle: 'var(--border-subtle)',
          strong: 'var(--border-strong)',
        },
        text: {
          1: 'var(--text-1)',
          2: 'var(--text-2)',
          3: 'var(--text-3)',
          muted: 'var(--text-muted)',
        },
        beam: {
          50: '#f0fdf4',
          100: '#dcfce7',
          400: '#4ade80',
          500: '#10b981',
          600: '#059669',
        },
        cyber: {
          900: '#05080f',
          800: '#0a0f1a',
          700: '#111a2e',
          600: '#1e293b',
        }
      },
      borderRadius: {
        'sm': 'var(--radius-sm)',
        'md': 'var(--radius-md)',
        'lg': 'var(--radius-lg)',
        'xl': 'var(--radius-xl)',
      },
      boxShadow: {
        'elevation-sm': 'var(--shadow-sm)',
        'elevation-md': 'var(--shadow-md)',
        'elevation-lg': 'var(--shadow-lg)',
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'Inter', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Courier New', 'monospace'],
      },
      transitionTimingFunction: {
        'out-custom': 'var(--ease-out)',
      },
      transitionDuration: {
        'hover': 'var(--duration-hover)',
        'state': 'var(--duration-state)',
        'enter': 'var(--duration-enter)',
      }
    },
  },
  plugins: [],
}
