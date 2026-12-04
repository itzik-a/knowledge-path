/* Is the window narrow (below 768px, where the app has its tab bar: the iPhone)? Follows resizes and turning. */
import { useEffect, useState } from "react";

const QUERY = "(max-width: 767px)";

export function useNarrow(): boolean {
  const [on, setOn] = useState(() => typeof matchMedia === "function" && matchMedia(QUERY).matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const m = matchMedia(QUERY);
    const f = () => setOn(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return on;
}
