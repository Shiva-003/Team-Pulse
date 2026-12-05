// The "model": find the 2-hour window of the day in which a person most often completes a habit.
// Plain counting, no machine learning, so every recommendation can be explained in one sentence.

export const SLOTS = 96; // the day in 15-minute slots (UTC when stored, local when analysed)
export const WINDOW_SLOTS = 8; // 2 hours
export const MIN_SAMPLES = 1; // completions needed before we say anything (one is enough)
export const MIN_SHARE = 0.5; // at least half of the completions must fall inside the window

export interface TimingAnalysis {
  windowStart: string; // HH:MM, local time
  windowEnd: string;
  suggestedTime: string; // HH:MM, local time: when to remind
  basedOn: number; // completions inside the window
  outOf: number; // all completions
  confidence: number; // basedOn / outOf, 0..1
}

/** Which UTC slot an instant falls in. */
export function slotOf(date: Date): number {
  return date.getUTCHours() * 4 + Math.floor(date.getUTCMinutes() / 15);
}

/** "HH:MM" for a slot number. Wraps around midnight. */
export function formatSlot(slot: number): string {
  const s = ((slot % SLOTS) + SLOTS) % SLOTS;
  const h = Math.floor(s / 4);
  const m = (s % 4) * 15;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Shift UTC slots to local slots. `tzOffsetMinutes` follows JavaScript's getTimezoneOffset():
 * UTC minus local time in minutes (India is -330, New York in winter is 300).
 */
export function toLocalSlots(utcSlots: number[], tzOffsetMinutes: number): number[] {
  const shift = Math.round(tzOffsetMinutes / 15);
  const local = new Array<number>(SLOTS).fill(0);
  for (let i = 0; i < SLOTS; i++) {
    local[(((i - shift) % SLOTS) + SLOTS) % SLOTS] = utcSlots[i] ?? 0;
  }
  return local;
}

/** The best window, or null when there is too little data or no clear habit of timing. */
export function analyse(utcSlots: number[], tzOffsetMinutes: number): TimingAnalysis | null {
  const slots = toLocalSlots(utcSlots, tzOffsetMinutes);
  const total = slots.reduce((a, b) => a + b, 0);
  if (total < MIN_SAMPLES) return null;

  // slide a 2-hour window around the clock, the earliest start wins a tie
  let bestStart = 0;
  let best = -1;
  for (let start = 0; start < SLOTS; start++) {
    let count = 0;
    for (let k = 0; k < WINDOW_SLOTS; k++) count += slots[(start + k) % SLOTS]!;
    if (count > best) {
      best = count;
      bestStart = start;
    }
  }
  if (best / total < MIN_SHARE) return null;

  // start the window at the first real completion inside it, not at an empty slot
  let first = 0;
  while (slots[(bestStart + first) % SLOTS] === 0) first++;
  const start = bestStart + first;
  return {
    windowStart: formatSlot(start),
    windowEnd: formatSlot(start + WINDOW_SLOTS),
    suggestedTime: formatSlot(start),
    basedOn: best,
    outOf: total,
    confidence: Math.round((best / total) * 100) / 100,
  };
}
