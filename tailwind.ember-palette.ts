/**
 * Ember palette for Tailwind's built-in colour names.
 *
 * Much of the app still uses raw classes such as `text-emerald-600` or `bg-amber-100`. Rather than
 * leave those on stock Tailwind hues, every built-in family is pointed at one of seven Ember ramps
 * with the same lightness ladder, so existing light/dark pairs keep their contrast (all checked to
 * WCAG AA: 700 on 100, 600 on white, 300/400 on the dark surfaces).
 *
 * New code should prefer the semantic tokens in tailwind.config.ts (success, warning, info,
 * destructive, primary, chart-*). These ramps exist so older code is on-brand, not as a palette
 * to pick new colours from.
 */
const success = { 50: "#F2F9F0", 100: "#E1F3DE", 200: "#C5E5C1", 300: "#A2D29C", 400: "#7AB773", 500: "#5E9D57", 600: "#468440", 700: "#356D2F", 800: "#295825", 900: "#234920", 950: "#132E11" };
const danger = { 50: "#FFF4F2", 100: "#FEE7E3", 200: "#FFCDC6", 300: "#FDAA9E", 400: "#F7796B", 500: "#DD5B4F", 600: "#C14137", 700: "#A22F28", 800: "#85251E", 900: "#6D211B", 950: "#47110D" };
const warning = { 50: "#FDF6EB", 100: "#FBEAD1", 200: "#F4D6A9", 300: "#E7BB75", 400: "#D09938", 500: "#B57F11", 600: "#986900", 700: "#7B560A", 800: "#644506", 900: "#533905", 950: "#352201" };
const copper = { 50: "#FFF4EF", 100: "#FEE8DB", 200: "#FED0B5", 300: "#F9AF82", 400: "#E58B50", 500: "#CB6F2D", 600: "#B05607", 700: "#914502", 800: "#773700", 900: "#632D02", 950: "#3F1B02" };
const info = { 50: "#F2F7FF", 100: "#E1EEFF", 200: "#C4DDFE", 300: "#A0C5F5", 400: "#79A7E2", 500: "#5E8DC9", 600: "#4675AF", 700: "#355F93", 800: "#2A4D78", 900: "#243F62", 950: "#142740" };
const plum = { 50: "#FDF3FA", 100: "#FCE5F3", 200: "#F5CDE6", 300: "#E8AED3", 400: "#D18AB9", 500: "#B76FA0", 600: "#9D5887", 700: "#82456F", 800: "#6B375B", 900: "#572E4A", 950: "#381B2F" };
const neutral = { 50: "#FCF6EE", 100: "#F2ECE4", 200: "#E0D9D2", 300: "#C8C1BA", 400: "#AAA39D", 500: "#8F8A83", 600: "#78726C", 700: "#625D56", 800: "#504B45", 900: "#433D38", 950: "#2A2520" };

export const emberPalette = {
  // success
  green: success,
  emerald: success,
  lime: success,
  teal: success,
  // error
  red: danger,
  rose: danger,
  // warning
  amber: warning,
  yellow: warning,
  // brand copper (was violet/indigo/purple accents and orange "hot" accents)
  orange: copper,
  violet: copper,
  purple: copper,
  indigo: copper,
  // information
  blue: info,
  sky: info,
  cyan: info,
  // secondary categorical
  pink: plum,
  fuchsia: plum,
  // warm neutrals
  slate: neutral,
  gray: neutral,
  zinc: neutral,
  neutral: neutral,
  stone: neutral,
};
