/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Noto Sans SC"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Noto Serif SC"', '"Noto Sans SC"', 'serif'],
      },
      colors: {
        primary: {
          50: '#fff6ef',
          100: '#ffe7d5',
          200: '#ffd1b0',
          300: '#f6b183',
          400: '#ea8757',
          500: '#d86a3d',
          600: '#b95630',
          700: '#8e4328',
          800: '#6e3522',
        },
        sand: {
          50: '#fffdf9',
          100: '#fff8ef',
          200: '#f8eee1',
          300: '#ebdcc9',
          400: '#ceb89b',
          500: '#aa8c6d',
          600: '#876d55',
          700: '#685241',
        },
        ink: {
          50: '#f7f4ef',
          100: '#ece6dd',
          200: '#d7cbbd',
          300: '#bca993',
          400: '#8f7763',
          500: '#6f5a49',
          600: '#564538',
          700: '#3c3027',
          800: '#241d18',
        },
        sage: {
          50: '#f4f8f3',
          100: '#e5efe2',
          200: '#cadbc5',
          300: '#aac3a2',
          400: '#7fa07a',
          500: '#5f7f5d',
          600: '#4b6549',
          700: '#3a4f39',
        },
      },
      boxShadow: {
        soft: '0 24px 60px rgba(109, 74, 48, 0.14)',
        panel: '0 18px 45px rgba(109, 74, 48, 0.12)',
      },
    },
  },
  plugins: [],
}
