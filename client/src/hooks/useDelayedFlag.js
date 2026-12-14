import { useState, useEffect } from 'react';

/**
 * Delays switching from false -> true to avoid flashing skeletons on fast (<delayMs) responses,
 * while immediately flipping back to false once loading completes.
 */
export function useDelayedFlag(active, delayMs = 180) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!active) {
      setVisible(false);
      return undefined;
    }
    const timer = setTimeout(() => {
      setVisible(true);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [active, delayMs]);

  return Boolean(active && visible);
}
