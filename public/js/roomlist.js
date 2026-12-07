// Pure helpers for the seat grid (no DOM, so test/ can import them in node).

/** Short name for a seat: long names are cut with an ellipsis. */
export const seatLabel = (name, max = 9) => (name.length > max ? name.slice(0, max - 1) + '…' : name);

/** [[count, enabled]]: the GM may pick 20/30/40/50 but never below the highest taken seat. */
export const seatCountsFor = (seats, counts = [20, 30, 40, 50]) => {
  const top = Math.max(1, ...seats.map((s) => s.seat));
  return counts.map((n) => [n, n >= top]);
};
