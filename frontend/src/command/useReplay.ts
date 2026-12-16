import { useCallback, useEffect, useState } from "react";

/** Seconds into the replay at which the story moves on; the last one ends it. */
const BEATS = [1, 3, 6, 8, 10, 14, 15, 17, 22];
const LAST_BEAT = BEATS[BEATS.length - 1];

/**
 * The 22-second scripted replay of the Command screen: `moment` is the last
 * beat reached, in seconds, and drives what the screen shows.
 */
export function useReplay(startPlaying: () => boolean) {
  const [playing, setPlaying] = useState(startPlaying);
  const [moment, setMoment] = useState(0);

  useEffect(() => {
    if (!playing) return;
    const timers = BEATS.map((second) =>
      window.setTimeout(() => {
        setMoment(second);
        if (second === LAST_BEAT) setPlaying(false);
      }, second * 1000),
    );
    return () => timers.forEach(clearTimeout);
  }, [playing]);

  const start = useCallback(() => {
    setMoment(0);
    setPlaying(true);
  }, []);
  const stop = useCallback(() => setPlaying(false), []);

  return { playing, moment, start, stop };
}
