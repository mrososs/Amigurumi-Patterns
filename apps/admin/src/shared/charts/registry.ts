import {
  ArcElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Filler,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';

let registered = false;

/** Tree-shaken Chart.js: only the line and doughnut pieces the dashboard uses. */
export function ensureChartsRegistered(): typeof Chart {
  if (!registered) {
    Chart.register(
      LineController,
      LineElement,
      PointElement,
      LinearScale,
      CategoryScale,
      DoughnutController,
      ArcElement,
      Tooltip,
      Filler,
    );
    registered = true;
  }
  return Chart;
}

/** Resolves a design-token custom property to a concrete colour for the canvas (which cannot read `var()`). */
export function tokenColor(name: string, fallback = '#888888'): string {
  if (typeof document === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}
