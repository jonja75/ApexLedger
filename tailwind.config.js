/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Whoop/Oura-style telemetry dark surfaces
        ink: { 950: '#07090C', 900: '#0C0F13', 850: '#11151A', 800: '#171C22', 700: '#232A33', 600: '#36404C' },
        // Apple Health-style grouped light surfaces
        paper: { 50: '#FFFFFF', 100: '#F2F2F7', 200: '#E5E5EA', 300: '#D1D1D6' },
        emerald: { 300: '#6EE7B7', 400: '#34D399', 500: '#10B981', 600: '#059669' },
        amber: { 300: '#FCD34D', 400: '#FBBF24', 500: '#F59E0B', 600: '#D97706' },
        rose: { 400: '#FB7185', 500: '#F43F5E', 600: '#E11D48' },
        sky: { 400: '#38BDF8', 500: '#0EA5E9' },
      },
      fontVariant: {},
    },
  },
  plugins: [],
};
