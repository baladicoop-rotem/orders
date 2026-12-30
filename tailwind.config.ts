import type { Config } from "tailwindcss";

// Baladi's own look, deliberately unlike the Walaja storefront it was forked
// from: cool light background, deep teal ("basil") as the main color, tomato
// as the accent, sun yellow for notices, and the rounded Rubik typeface.
const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        paper: {
          DEFAULT: "#F2F6F5",
          light: "#FFFFFF",
          dark: "#DDE8E6",
        },
        basil: {
          50: "#E6F3F3",
          100: "#C8E6E7",
          200: "#A2D2D5",
          600: "#127880",
          700: "#0D6168",
          800: "#0A4B51",
          900: "#07373B",
        },
        tomato: {
          100: "#FFE4DC",
          400: "#F37A5C",
          600: "#DD4B2A",
          700: "#B53A1F",
        },
        ink: {
          DEFAULT: "#1B2A2C",
          600: "#4A5D60",
        },
        sun: {
          200: "#FFF0BF",
          400: "#FFD25E",
          600: "#D9A300",
        },
      },
      fontFamily: {
        display: ["var(--font-rubik)", "Arial", "sans-serif"],
        sans: ["var(--font-rubik)", "Arial", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
