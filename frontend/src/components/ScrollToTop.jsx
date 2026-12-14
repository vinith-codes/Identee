// A new page starts at its top (clicking "Names & numbers" low on the home page opened the team page at its
// bottom). Going back / forward (POP) keeps the place the browser restores, and a link to #section is left alone.
// useLayoutEffect: the scroll moves BEFORE the new page is painted — with useEffect the browser first drew the
// new page at the old scroll position (its footer) and then jumped, a flash that could show both at once.
// (14 Dec 2026) Only when the page itself changes: a shop filter tap (colour, Men / Women, sort, search — it changes
// only the ?query, as a "replace") changed the navigation type, and that alone used to throw the customer back to the
// top of the page on their first tap.
import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

export default function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const type = useNavigationType();
  const last = useRef(null); // the page (path + #) this last ran for
  useLayoutEffect(() => {
    const where = `${pathname}${hash}`;
    const moved = last.current !== where;
    last.current = where;
    if (!moved || type === "POP" || hash) return;
    window.scrollTo(0, 0);
  }, [pathname, hash, type]);
  return null;
}
