import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: { extend: { colors: { ink: "#08090d", panel: "#10121a", line: "#242733", violet: "#9a82ff" }, boxShadow: { glow: "0 0 35px rgba(133,104,255,.16)" } } },
  plugins: []
};
export default config;
