import { useLocation } from "react-router-dom";

/** Shows the current address, for tests that follow a navigation. */
export function Where() {
  const { pathname, search } = useLocation();
  return <output aria-label="Address">{pathname}{search}</output>;
}
