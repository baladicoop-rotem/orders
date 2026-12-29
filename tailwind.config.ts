import type { Config } from "tailwindcss";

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
        parchment: {
          DEFAULT: "#F0EAD8",
          light: "#F7F3E8",
          dark: "#E4DAC0",
        },
        olive: {
          50: "#EEF0E4",
          200: "#C9D1A8",
          600: "#5C6B2E",
          700: "#4B5624",
          800: "#3A431C",
          900: "#2B3115",
        },
        fig: {
          100: "#F0DEDF",
          400: "#A85D64",
          600: "#7A3540",
          700: "#63272F",
        },
        ink: {
          DEFAULT: "#2A251E",
          600: "#4A4238",
        },
        wheat: {
          200: "#EDDFB8",
          400: "#D9C089",
          600: "#B8923F",
        },
      },
      fontFamily: {
        display: ["var(--font-frank-ruhl)", "serif"],
        sans: ["var(--font-heebo)", "Arial", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
