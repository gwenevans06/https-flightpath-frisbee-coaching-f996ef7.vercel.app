import AiFormCheck from "@/components/AiFormCheck";
import BookForm from "@/components/BookForm";
import Simulator from "@/components/Simulator";
import ThrowTabs from "@/components/ThrowTabs";
import { PreviewBar, TierProvider } from "@/components/TierProvider";

// Paste your payment links here (for example a Stripe Payment Link) to turn the buttons into "Join".
// (Stripe checkout will replace this in a later feature.)
const PAYMENT_LINKS: Record<"player" | "pro", string> = { player: "", pro: "" };

function JoinButton({ plan }: { plan: "player" | "pro" }) {
  const link = PAYMENT_LINKS[plan];
  const name = plan === "pro" ? "Pro" : "Player";
  return (
    <a className="btn" data-join={plan} href={link || "#book"}>
      {link ? "Join " + name : "Ask about " + name}
    </a>
  );
}

const label = { fontFamily: "Bricolage Grotesque, sans-serif", fontWeight: 700, fontSize: 15, fill: "var(--ink)", textAnchor: "middle" } as const;

export default function Home() {
  return (
    <TierProvider>
      <header>
        <div className="wrap">
          <a className="logo" href="#top" id="top">
            <svg width="38" height="30" viewBox="0 0 38 30" aria-hidden="true">
              <path d="M3 27C8 8 20 4 33 5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 5" />
              <ellipse cx="31" cy="6" rx="6" ry="2.8" fill="#FFC22E" stroke="currentColor" strokeWidth="2" transform="rotate(-12 31 6)" />
            </svg>
            FlightPath
          </a>
          <nav aria-label="Main">
            <a href="#simulator">Simulator</a>
            <a href="#throws">Throws</a>
            <a href="#coaching">Coaching</a>
            <a href="#ai">AI form check</a>
            <a href="#membership">Membership</a>
            <a href="#book">Book</a>
          </nav>
        </div>
      </header>
      <PreviewBar />

      <main>
        <div className="wrap hero" id="simulator">
          <div>
            <p className="byline">
              <span className="dot" aria-hidden="true"></span>
              <span><strong>Gwen Evans</strong> &middot; Founder &amp; head coach</span>
            </p>
            <h1>Better throwing form, coached one-on-one.</h1>
            <p className="lede">
              I coach players on the backhand, forehand, and hammer. Try the simulator to see how release angle and power bend a flight, then book a session to fix your own throw.
            </p>
            <a className="btn" href="#book">Book a session</a>{" "}
            <a className="btn ghost" href="#ai">Try the AI form check</a>
          </div>
          <Simulator />
        </div>

        <section id="gallery">
          <div className="wrap">
            <h2>The throw at a glance</h2>
            <p className="sub">The grip, the motion, and the flight, drawn from the cues in the next section.</p>
            <div className="gallery">
              <figure className="wide">
                <svg viewBox="0 0 720 260" role="img" aria-label="Illustration of a backhand in three frames: reaching back, pulling across the chest, and releasing toward the target">
                  <rect y="215" width="720" height="45" fill="var(--field)" />
                  <line x1="0" y1="215" x2="720" y2="215" stroke="var(--grass)" strokeWidth="3" />
                  <g fill="none" stroke="var(--ink)" strokeLinecap="round" strokeLinejoin="round">
                    <g transform="translate(130 0)">
                      <circle cx="0" cy="70" r="12" fill="var(--ink)" stroke="none" />
                      <path d="M0 86L-4 150M-4 150L-26 214M-4 150L22 214" strokeWidth="7" />
                      <path d="M0 102L-34 118L-62 112" strokeWidth="6" />
                      <ellipse cx="-72" cy="111" rx="16" ry="5" fill="#FFC22E" strokeWidth="3" transform="rotate(-10 -72 111)" />
                    </g>
                    <g transform="translate(350 0)">
                      <circle cx="0" cy="70" r="12" fill="var(--ink)" stroke="none" />
                      <path d="M0 86L0 150M0 150L-14 214M0 150L34 214" strokeWidth="7" />
                      <path d="M0 102L26 122L2 132" strokeWidth="6" />
                      <ellipse cx="-8" cy="134" rx="16" ry="5" fill="#FFC22E" strokeWidth="3" />
                    </g>
                    <g transform="translate(540 0)">
                      <circle cx="4" cy="70" r="12" fill="var(--ink)" stroke="none" />
                      <path d="M4 86L8 150M8 150L-18 214M8 150L52 214" strokeWidth="7" />
                      <path d="M4 102L48 100L86 92" strokeWidth="6" />
                      <ellipse cx="100" cy="90" rx="16" ry="5" fill="#FFC22E" strokeWidth="3" transform="rotate(-8 100 90)" />
                      <path d="M122 84L152 80M122 96L148 96" strokeWidth="3" opacity=".5" />
                    </g>
                  </g>
                  <g {...label}>
                    <text x="130" y="245">Reach</text>
                    <text x="350" y="245">Pull across</text>
                    <text x="560" y="245">Release</text>
                  </g>
                </svg>
                <figcaption>A backhand in three frames: reach back, pull across the chest, release toward the target.</figcaption>
              </figure>
              <figure>
                <svg viewBox="0 0 300 260" role="img" aria-label="Top view of a disc with a thumb on top and an index finger along the rim">
                  <rect width="300" height="260" fill="var(--field)" />
                  <circle cx="140" cy="130" r="96" fill="#FFC22E" stroke="var(--ink)" strokeWidth="5" />
                  <circle cx="140" cy="130" r="72" fill="none" stroke="var(--ink)" strokeWidth="2.5" opacity=".6" />
                  <circle cx="140" cy="130" r="44" fill="none" stroke="var(--ink)" strokeWidth="2.5" opacity=".6" />
                  <rect x="127" y="72" width="28" height="74" rx="14" fill="var(--paper)" stroke="var(--ink)" strokeWidth="4" />
                  <rect x="218" y="104" width="26" height="70" rx="13" fill="var(--paper)" stroke="var(--ink)" strokeWidth="4" transform="rotate(-8 231 139)" />
                </svg>
                <figcaption>Backhand grip from above: thumb on top, index finger along the rim.</figcaption>
              </figure>
              <figure className="full">
                <svg viewBox="0 0 1080 260" role="img" aria-label="Illustration of a disc leaving a thrower's hand, arcing through the air, and landing on a target ring">
                  <rect y="200" width="1080" height="60" fill="var(--field)" />
                  <line x1="0" y1="200" x2="1080" y2="200" stroke="var(--grass)" strokeWidth="3" />
                  <g fill="none" stroke="var(--grass)" strokeWidth="3">
                    <ellipse cx="1000" cy="226" rx="46" ry="12" />
                    <ellipse cx="1000" cy="226" rx="20" ry="5" />
                  </g>
                  <g fill="none" stroke="var(--ink)" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="90" cy="112" r="12" fill="var(--ink)" stroke="none" />
                    <path d="M90 128L94 168M94 168L74 200M94 168L118 200" strokeWidth="7" />
                    <path d="M92 140L130 132L160 120" strokeWidth="6" />
                    <path d="M180 114C400 10 780 10 966 194" strokeWidth="3" strokeDasharray="2 10" opacity=".7" />
                    <ellipse cx="172" cy="116" rx="18" ry="6" fill="#FFC22E" strokeWidth="3" transform="rotate(-10 172 116)" />
                    <ellipse cx="968" cy="196" rx="18" ry="6" fill="#FFC22E" strokeWidth="3" transform="rotate(24 968 196)" />
                  </g>
                  <g {...label}>
                    <text x="100" y="240">Release</text>
                    <text x="1000" y="252">Target</text>
                  </g>
                </svg>
                <figcaption>The flight: a slight hyzer release lets the disc arc out and settle onto the target.</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className="alt" id="throws">
          <div className="wrap">
            <h2>The three throws I coach</h2>
            <p className="sub">These are the cues I start with in every session. Work through them in order and fix the first one that feels off.</p>
            <ThrowTabs />
          </div>
        </section>

        <section id="coaching">
          <div className="wrap">
            <h2>How coaching works</h2>
            <p className="sub">Most throwing problems come from one or two habits. The goal of every session is to find yours and replace it.</p>
            <ol className="steps">
              <li>Send me a short phone video of your throw, from the side and from behind.</li>
              <li>I review it and pick the first thing to fix.</li>
              <li>We work on it together in a session, in person or over video.</li>
              <li>You leave with two or three drills to repeat, and we check your progress next time.</li>
            </ol>
            <div className="plans">
              <div><h3>AI form check</h3><p>Upload a throw and get written feedback in minutes. Costs much less than a coaching session.</p></div>
              <div><h3>Video form check</h3><p>Send a video and get written feedback with the cues to work on.</p></div>
              <div><h3>One-on-one session</h3><p>A live session focused on one throw, with drills you can take home.</p></div>
              <div><h3>Ongoing coaching</h3><p>Regular sessions with progress checks, for players working toward a specific goal.</p></div>
            </div>
          </div>
        </section>

        <section className="alt" id="ai">
          <AiFormCheck />
        </section>

        <section id="membership">
          <div className="wrap">
            <h2>Memberships</h2>
            <p className="sub">Start free. Move up when you want fault fixes, a drill plan for each throw, and form checks.</p>
            <div className="tiers">
              <div><h3>Visitor</h3><ul><li>Throw simulator</li><li>Grip and cues for all three throws</li><li>Drill library</li></ul></div>
              <div><h3>Player</h3><ul><li>Everything in Visitor</li><li>Fault fixes and a four-week drill plan for each throw</li><li>AI form check</li></ul><JoinButton plan="player" /></div>
              <div><h3>Pro</h3><ul><li>Everything in Player</li><li>Advanced variations for each throw</li><li>A coach review of a video you send</li></ul><JoinButton plan="pro" /></div>
            </div>
          </div>
        </section>

        <section className="alt" id="drills">
          <div className="wrap drills">
            <h2>Drills I assign between sessions</h2>
            <p className="sub">Each drill isolates one part of the throw, so the work you do on your own keeps building on what we cover together.</p>
            <details open>
              <summary>Pivot drill <small>5 minutes</small></summary>
              <p>Stand with your feet shoulder-width apart and take slow backhands at a target 10 meters away. Pivot on the back foot every time. If the disc doesn&rsquo;t spin cleanly, shorten the reach and slow down.</p>
            </details>
            <details>
              <summary>Kneeling throws <small>5 minutes</small></summary>
              <p>Kneel on both knees and throw to a partner 8 meters away. With your legs out of the throw, you can feel how much the wrist and forearm contribute to spin.</p>
            </details>
            <details>
              <summary>Hyzer line drill <small>10 minutes</small></summary>
              <p>Throw ten backhands at a cone 20 meters away with a slight hyzer, then ten flat. Mark where each one lands. The gap between the two groups shows how much release angle changes your flight.</p>
            </details>
            <details>
              <summary>Fifteen-meter catch <small>10 minutes</small></summary>
              <p>Throw twenty discs to a partner at 15 meters, aiming for chest height. Your partner calls out whether each one arrived high, low, or flat. Adjust your release one cue at a time.</p>
            </details>
          </div>
        </section>

        <section id="book">
          <div className="wrap">
            <h2>Book a session</h2>
            <p className="sub">Tell me which throw you want to work on and I&rsquo;ll reply with available times.</p>
            <BookForm />
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap">
          <span>FlightPath: frisbee throwing coaching. Founded and coached by Gwen Evans. &copy; 2026 Gwen Evans.</span>
          <span><a href="#book">Book a session</a></span>
        </div>
      </footer>
    </TierProvider>
  );
}
