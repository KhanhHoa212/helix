import tailwindcssAnimate from "tailwindcss-animate";

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "var(--blue-50)",
          100: "var(--blue-100)",
          200: "var(--blue-200)",
          300: "var(--blue-300)",
          400: "var(--blue-400)",
          500: "var(--blue-500)",
          600: "var(--blue-600)",
          700: "var(--blue-700)",
          800: "var(--blue-800)",
          900: "var(--blue-900)",
          950: "var(--blue-950)",
        },
        workbridge: {
          blue: "var(--blue-500)",
          "blue-dk": "var(--blue-700)",
          canvas: "var(--canvas)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          foreground: "var(--accent-foreground)",
          100: "var(--orange-100)",
          500: "var(--orange-500)",
          600: "var(--orange-600)",
          700: "var(--orange-700)",
          800: "var(--orange-800)",
        },
        ink: {
          DEFAULT: "var(--ink)",
          2: "var(--ink-2)",
          3: "var(--ink-3)",
          muted: "var(--ink-2)",
          subtle: "var(--ink-3)",
        },
        canvas: "var(--canvas)",
        surface: {
          DEFAULT: "var(--surface)",
          2: "var(--surface-2)",
          muted: "var(--surface-2)",
          hover: "var(--surface-hover)",
        },
        line: {
          DEFAULT: "var(--line)",
          dark: "var(--line-dark)",
        },
        background: "var(--background)",
        foreground: "var(--foreground)",
        card: {
          DEFAULT: "var(--card)",
          foreground: "var(--card-foreground)",
        },
        popover: {
          DEFAULT: "var(--popover)",
          foreground: "var(--popover-foreground)",
        },
        primary: {
          DEFAULT: "var(--primary)",
          foreground: "var(--primary-foreground)",
        },
        secondary: {
          DEFAULT: "var(--secondary)",
          foreground: "var(--secondary-foreground)",
        },
        muted: {
          DEFAULT: "var(--muted)",
          foreground: "var(--muted-foreground)",
        },
        destructive: {
          DEFAULT: "var(--destructive)",
          foreground: "var(--destructive-foreground)",
        },
        border: "var(--border)",
        input: "var(--input)",
        ring: "var(--ring)",
        chart: {
          1: "var(--chart-1)",
          2: "var(--chart-2)",
          3: "var(--chart-3)",
          4: "var(--chart-4)",
          5: "var(--chart-5)",
        },
        practice: {
          canvas: "#f2f7f2",
          panel: "#ffffff",
          card: "#ffffff",
          "card-hover": "#f8fbf8",
          ink: "#17251e",
          muted: "#637268",
          line: "#dde8df",
          "line-strong": "#c9d9cd",
          soft: "#eef5ef",
          "soft-hover": "#e3ede6",
          accent: "#4f7d64",
          "accent-strong": "#446f57",
          "accent-soft": "#e7f0e9",
          warm: "#c47a4a",
          "warm-soft": "#f9efe7",
        },
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        DEFAULT: "var(--radius)",
        lg: "var(--radius-lg)",
      },
      boxShadow: {
        "2xs": "0 1px 1px 0 rgb(0 0 0 / 0.04)",
        xs: "0 1px 2px 0 rgb(0 0 0 / 0.05)",
        sm: "var(--shadow-sm)",
        md: "var(--shadow-md)",
      },
      backdropBlur: {
        xs: "2px",
      },
      opacity: {
        12: "0.12",
        14: "0.14",
      },
      fontFamily: {
        sans: ["var(--app-font)"],
      },
      screens: {
        xs: "360px",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};
