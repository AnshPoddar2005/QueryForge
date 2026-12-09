export const PALETTE = [
  '#22d3ee', // cyan
  '#818cf8', // indigo
  '#a78bfa', // violet
  '#34d399', // emerald
  '#fbbf24', // amber
  '#fb7185', // rose
  '#38bdf8', // sky
  '#f472b6', // pink
];

export const colorAt = (i) => PALETTE[i % PALETTE.length];
export const gradientId = (prefix, i) => `${prefix}-${i}`;