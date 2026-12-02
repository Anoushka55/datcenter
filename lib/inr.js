// lib/inr.js — INR everywhere.
//
// The illustrative portfolios that shipped with the app were authored in US dollars. They are
// restated in INR at one declared rate, so no screen or export shows a dollar sign or mixes
// units. The rate applies only to those invented sample figures; the demo pack is INR at source.
export const INR_PER_USD_SAMPLE = 84;

const IN = (dp) => new Intl.NumberFormat('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp });

/** Whole rupees as an Indian finance audience reads them: rupees, lakh or crore. */
export function inr(rupees) {
  if (rupees === null || rupees === undefined || Number.isNaN(Number(rupees))) return '—';
  const r = Number(rupees); const a = Math.abs(r);
  if (a >= 1e7) { const cr = r / 1e7; return `₹${IN(Math.abs(cr) < 10 ? 2 : Math.abs(cr) < 1000 ? 1 : 0).format(cr)} crore`; }
  if (a >= 1e5) return `₹${IN(1).format(r / 1e5)} lakh`;
  return `₹${IN(a < 100 ? 2 : 0).format(r)}`;
}

/** A sample figure in US dollars, restated in INR. */
export const inrUsd = (usd) => inr(Number(usd) * INR_PER_USD_SAMPLE);
/** A sample figure in millions of US dollars (the usual "$x M"), restated in INR. */
export const inrUsdM = (m) => inr(Number(m) * 1e6 * INR_PER_USD_SAMPLE);
/** A sample figure in thousands of US dollars, restated in INR. */
export const inrUsdK = (k) => inr(Number(k) * 1e3 * INR_PER_USD_SAMPLE);
/** Crore value of a sample figure in millions of US dollars (for charts that need a number). */
export const crFromUsdM = (m) => Math.round(Number(m) * INR_PER_USD_SAMPLE * 10) / 100;
