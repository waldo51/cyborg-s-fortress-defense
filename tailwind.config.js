/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        collective: {
          bg: '#0F172A',
          panel: '#111827',
          surface: '#1E293B',
          border: '#334155',
          crimson: '#EF4444',
          laser: '#FF2E4C',
          amber: '#F59E0B',
          steel: '#94A3B8',
        },
      },
      fontFamily: {
        mono: [
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'Liberation Mono',
          'Courier New',
          'monospace',
        ],
      },
    },
  },
  plugins: [],
};
