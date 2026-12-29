/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{astro,html,js,jsx,ts,tsx}'],
  darkMode: 'class',
  future: {
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      fontFamily: {
        sans: ['Geist', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'Menlo', 'monospace'],
      },
      colors: {
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        'surface-alt': 'var(--bg-surface-alt)',
        'surface-hover': 'var(--bg-surface-hover)',
        ink: 'var(--text-primary)',
        'ink-secondary': 'var(--text-secondary)',
        'ink-muted': 'var(--text-muted)',
        hairline: 'var(--border-hairline)',
        accent: 'var(--accent-primary)',
        'on-accent': 'var(--on-accent-primary)',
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
        violet: {
          DEFAULT: 'var(--violet)',
          bg: 'var(--violet-bg)',
          fg: 'var(--violet-fg)',
        },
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
        soft: 'var(--shadow)',
        floating: 'var(--shadow-floating)',
      },
    },
  },
  plugins: [],
};
