/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"DM Sans"', 'sans-serif'],
        heading: ['"Poppins"', '"DM Sans"', 'sans-serif'],
      },
      colors: {
        indigo: {
          50: '#FDF5F6',
          100: '#FCE8EA',
          200: '#F5C6CB',
          300: '#EA9AA3',
          400: '#DC5D6B',
          500: '#C52031',
          600: '#C52031',
          700: '#A91B2A',
          800: '#881522',
          900: '#1D2530',
          950: '#0C1620',
        },
        amber: {
          50: '#fffbe finished',
          700: '#b45309',
          800: '#92400e',
          900: '#78350f',
        },
        cafe: {
          50: '#FAF6F0',
          100: '#F4ECE1',
          200: '#E6D7C3',
          300: '#D5BEA3',
          400: '#C29B7F',
          500: '#A67B5B',
          600: '#8C5E3C',
          700: '#6F432A',
          800: '#4F2D19',
          900: '#331B0E',
        }
      }
    },
  },
  plugins: [],
}
