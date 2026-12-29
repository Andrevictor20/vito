/** @type {import('tailwindcss').Config} */
export default {
  future: { hoverOnlyWhenSupported: true },
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        canvas: 'var(--bg-canvas)',
        surface: {
          DEFAULT: 'var(--bg-surface)',
          alt: 'var(--bg-surface-alt)',
          hover: 'var(--bg-surface-hover)',
          elevated: 'var(--bg-surface-alt)',
        },
        surf: 'var(--bg-surface-alt)',
        ink: 'var(--text-primary)',
        muted: 'var(--text-secondary)',
        line: 'var(--border-hairline)',
        border: 'var(--border-hairline)',
        acc: 'var(--emerald)',
        primary: {
          DEFAULT: 'var(--accent-primary)',
          foreground: 'var(--on-accent-primary)',
        },
        sidebar: {
          DEFAULT: 'var(--sidebar-bg)',
          foreground: 'var(--sidebar-fg)',
          border: 'var(--sidebar-border)',
        },
        tone: {
          emerald: {
            DEFAULT: 'var(--emerald)',
            bg: 'var(--emerald-bg)',
            fg: 'var(--emerald-fg)',
          },
          sky: {
            DEFAULT: 'var(--sky)',
            bg: 'var(--sky-bg)',
            fg: 'var(--sky-fg)',
          },
          coral: {
            DEFAULT: 'var(--coral)',
            bg: 'var(--coral-bg)',
            fg: 'var(--coral-fg)',
          },
          amber: {
            DEFAULT: 'var(--amber)',
            bg: 'var(--amber-bg)',
            fg: 'var(--amber-fg)',
          },
          mint: {
            DEFAULT: 'var(--mint)',
            bg: 'var(--mint-bg)',
            fg: 'var(--mint-fg)',
          },
          orange: {
            DEFAULT: 'var(--orange-accent)',
            bg: 'var(--orange-accent-bg)',
            fg: 'var(--orange-accent-fg)',
          },
          violet: {
            DEFAULT: 'var(--violet)',
            bg: 'var(--violet-bg)',
            fg: 'var(--violet-fg)',
          },
        },
      },
      fontFamily: {
        sans: ['Geist', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Geist', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['Geist Mono', 'ui-monospace', 'Menlo', 'monospace'],
      },
      borderRadius: {
        xs: 'var(--radius-xs)',
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        card: 'var(--radius-card)',
        sheet: 'var(--radius-sheet)',
        pill: 'var(--radius-pill)',
      },
      boxShadow: {
        floating: 'var(--shadow-floating)',
        'vito-card': 'var(--shadow)',
        'vito-elevated': 'var(--shadow-floating)',
      },
    },
  },
  plugins: [],
}
