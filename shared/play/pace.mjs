import {DURATIONS, VERSION_RE, validModifier} from './core.mjs';

export function ghostScope(version, challenge, duration, targetHint, modifier = 'standard') {
  const validVersion = typeof version === 'string' &&
    ((VERSION_RE.test(version) && !version.startsWith('demo-')) || /^local-[0-9a-f]{24}$/.test(version));
  if (!validVersion || !/^c-[0-9a-f]{20}$/.test(challenge) || !DURATIONS.includes(duration) ||
      typeof targetHint !== 'boolean' || !validModifier(modifier)) return null;
  return [version, challenge, duration, targetHint ? 'on' : 'off', modifier].join('|');
}

export function ghostHopCount(ghost, elapsed) {
  if (!ghost || !Number.isFinite(elapsed)) return 0;
  let low = 0, high = ghost.times.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (ghost.times[middle] <= elapsed) low = middle + 1;
    else high = middle;
  }
  return low;
}
