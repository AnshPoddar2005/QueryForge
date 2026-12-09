/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#090D16',
        panel: '#0d1424',
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      keyframes: {
        fadeUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideIn: {
          '0%': { transform: 'translateX(100%)' },
          '100%': { transform: 'translateX(0)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        glowCyan: {
          '0%, 100%': { boxShadow: '0 0 0 1px rgba(52,211,153,0.35), 0 0 18px rgba(52,211,153,0.25)' },
          '50%': { boxShadow: '0 0 0 1px rgba(52,211,153,0.6), 0 0 30px rgba(34,211,238,0.45)' },
        },
        glowIndigo: {
          '0%, 100%': { boxShadow: '0 0 0 1px rgba(129,140,248,0.35), 0 0 18px rgba(129,140,248,0.22)' },
          '50%': { boxShadow: '0 0 0 1px rgba(167,139,250,0.6), 0 0 30px rgba(129,140,248,0.4)' },
        },
      },
      animation: {
        'fade-up': 'fadeUp 0.45s ease-out both',
        'slide-in': 'slideIn 0.3s cubic-bezier(0.22, 1, 0.36, 1) both',
        'fade-in': 'fadeIn 0.2s ease-out both',
        'glow-cyan': 'glowCyan 2.6s ease-in-out infinite',
        'glow-indigo': 'glowIndigo 2.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};