import { useCallback, useRef } from 'react';

/** A callback that never changes but always calls the latest version: for memoized children. Its `length` is 0 */
export function useStableCallback<A extends unknown[], R>(callback: (...args: A) => R): (...args: A) => R {
  const latest = useRef(callback);
  latest.current = callback;
  return useCallback((...args: A) => latest.current(...args), []);
}
