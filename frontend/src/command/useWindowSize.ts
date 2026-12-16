import { useEffect, useState } from "react";

const measure = () => ({ width: window.innerWidth, height: window.innerHeight });

/** The browser window's inner size, kept current on resize. */
export function useWindowSize() {
  const [size, setSize] = useState(measure);
  useEffect(() => {
    const resize = () => setSize(measure());
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  return size;
}
