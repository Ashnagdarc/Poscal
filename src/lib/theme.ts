// theme-color must travel with the `dark` class, not be set once at boot.
const THEME_COLOR_LIGHT = "#E9E6EC";
const THEME_COLOR_DARK = "#101614";

export function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark ? THEME_COLOR_DARK : THEME_COLOR_LIGHT);
}
