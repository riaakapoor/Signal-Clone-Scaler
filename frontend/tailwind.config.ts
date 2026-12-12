import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        signal: {
          blue: "#3A76F0",
          "blue-hover": "#2F68DF",
          "blue-soft": "#E8EEFF",
          "rail-light": "#F3F4F6",
          "rail-dark": "#202124",
          "sidebar-light": "#F5F5F5",
          "sidebar-dark": "#202124",
          "canvas-light": "#FFFFFF",
          "canvas-dark": "#1B1C1E",
          "surface-light": "#F0F1F3",
          "surface-dark": "#2B2D31",
          "bubble-in-light": "#E9E9EB",
          "bubble-in-dark": "#303236",
          "border-light": "#E1E3E6",
          "border-dark": "#383A3F",
        },
      },
      fontFamily: {
        sans: [
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
