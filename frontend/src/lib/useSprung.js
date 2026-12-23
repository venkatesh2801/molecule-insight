import { useEffect } from "react";
import { useReducedMotion, useSpring } from "framer-motion";

// A spring in data space. Charts convert it to pixels, so resizing the window never lags
// while changing the data still glides from the old value to the new one.
export default function useSprung(target, { from, delay = 0 } = {}) {
  const reduce = useReducedMotion();
  const value = useSpring(from ?? target, { stiffness: 130, damping: 19, mass: 1 });

  useEffect(() => {
    if (reduce) {
      value.jump(target);
      return undefined;
    }
    const id = setTimeout(() => value.set(target), delay);
    return () => clearTimeout(id);
  }, [target, reduce, delay, value]);

  return value;
}
