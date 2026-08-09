const themeColor = (name) => `rgb(var(--theme-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        slate: {
          850: '#151F32',
          900: '#0f172a',
          950: '#020617'
        },
        primary: {
          400: '#38bdf8',
          500: '#0ea5e9',
          600: '#0284c7'
        },
        canvas: themeColor('canvas'),
        sidebar: themeColor('sidebar'),
        panel: themeColor('panel'),
        surface: themeColor('surface'),
        raised: themeColor('raised'),
        edge: themeColor('edge'),
        ink: {
          DEFAULT: themeColor('ink'),
          subtle: themeColor('ink-subtle'),
          muted: themeColor('ink-muted'),
          faint: themeColor('ink-faint')
        },
        accent: themeColor('accent'),
        danger: themeColor('danger'),
        warning: themeColor('warning'),
        info: themeColor('info'),
        success: themeColor('success')
      }
    }
  },
  plugins: []
};
