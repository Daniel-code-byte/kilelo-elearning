/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 50: '#EEF2F8', 100: '#D6DEEB', 200: '#AEBDD6', 600: '#1E3A64', 700: '#142C4E', 800: '#0F2441', 900: '#0B1F3A', 950: '#06142A' },
        gold: { 50: '#FDF8EC', 100: '#FAEDCC', 300: '#EBC868', 400: '#DDB13F', 500: '#C8961E', 600: '#A67A12' },
        ink: '#0F172A',
      },
      fontFamily: { sans: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'] },
      boxShadow: { card: '0 1px 2px rgba(11,31,58,.06), 0 1px 3px rgba(11,31,58,.08)' },
    },
  },
  plugins: [],
};
