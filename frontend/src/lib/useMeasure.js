import { useEffect, useRef, useState } from "react";

// Width of an element, kept current with a ResizeObserver.
export function useWidth(initial = 640) {
  const ref = useRef(null);
  const [width, setWidth] = useState(initial);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    setWidth(Math.round(node.getBoundingClientRect().width) || initial);
    return () => observer.disconnect();
  }, [initial]);

  return [ref, width];
}
