import AuthNav from "./AuthNav";

/* Header and footer shared by every page. Section links start with "/" so they
   also work from the login and dashboard pages (on the homepage they just scroll). */

export function SiteHeader() {
  return (
    <header>
      <div className="wrap">
        <a className="logo" href="/#top" id="top">
          <svg width="38" height="30" viewBox="0 0 38 30" aria-hidden="true">
            <path d="M3 27C8 8 20 4 33 5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 5" />
            <ellipse cx="31" cy="6" rx="6" ry="2.8" fill="#FFC22E" stroke="currentColor" strokeWidth="2" transform="rotate(-12 31 6)" />
          </svg>
          FlightPath
        </a>
        <nav aria-label="Main">
          <a href="/#simulator">Simulator</a>
          <a href="/#throws">Throws</a>
          <a href="/#coaching">Coaching</a>
          <a href="/#ai">AI form check</a>
          <a href="/#membership">Membership</a>
          <a href="/#book">Book</a>
          <AuthNav />
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer>
      <div className="wrap">
        <span>FlightPath: frisbee throwing coaching. Founded and coached by Gwen Evans. &copy; 2026 Gwen Evans.</span>
        <span><a href="/#book">Book a session</a></span>
      </div>
    </footer>
  );
}
