/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "var(--blue-50)",
          100: "var(--blue-100)",
          600: "var(--blue-600)",
          700: "var(--blue-700)",
          800: "var(--blue-800)",
          900: "var(--blue-900)",
          950: "var(--blue-950)",
        },
        accent: {
          100: "var(--orange-100)",
          500: "var(--orange-500)",
          600: "var(--orange-600)",
          700: "var(--orange-700)",
        },
        ink: {
          DEFAULT: "var(--ink)",
          muted: "var(--ink-2)",
          subtle: "var(--ink-3)",
        },
        canvas: "var(--canvas)",
        surface: {
          DEFAULT: "var(--surface)",
          muted: "var(--surface-2)",
        },
        line: {
          DEFAULT: "var(--line)",
          dark: "var(--line-dark)",
        },
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        DEFAULT: "var(--radius)",
        lg: "var(--radius-lg)",
      },
      boxShadow: {
        sm: "var(--shadow-sm)",
        md: "var(--shadow-md)",
      },
      fontFamily: {
        sans: ['"Segoe UI"', "Arial", "Helvetica", "sans-serif"],
      },
      screens: {
        xs: "360px",
      },
    },
  },
  // Existing base rules stay authoritative until their visual-regression
  // checkpoint is migrated. Enabling Preflight early would change the baseline.
  corePlugins: {
    preflight: false,
  },
  plugins: [],
};
