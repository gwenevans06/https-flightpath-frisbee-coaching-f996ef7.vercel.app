import { drillAnchor, drillById } from "@/lib/form-check/drills";
import { SHOT_LABEL, type SavedFormCheck } from "@/lib/form-check/schema";

/* Shows one form check in the four FlightPath feedback sections. Used on the homepage and dashboard. */

const NAME = { backhand: "Backhand", forehand: "Forehand", hammer: "Hammer" } as const;

function Frames({ list }: { list: number[] }) {
  if (!list.length) return null;
  return <span className="fc-frames"> ({list.length === 1 ? "frame" : "frames"} {list.join(", ")})</span>;
}

export function formatWhen(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York",
  }) + " ET";
}

export default function FormCheckResult({ check, showMeta = true }: { check: SavedFormCheck; showMeta?: boolean }) {
  const f = check.feedback;
  const drill = f.drill ? drillById(f.drill.id) : undefined;
  return (
    <div className="fc">
      {showMeta && (
        <p className="note fc-meta">
          {NAME[check.throwType]}
          {check.shot && check.shot !== "unsure" ? ` (${SHOT_LABEL[check.shot].toLowerCase()})` : ""} · {check.hand}-handed · {check.frameCount} frames ·{" "}
          {formatWhen(check.createdAt)} · {f.assessable ? `Confidence: ${f.confidence}` : "Unable to assess"}
        </p>
      )}
      {!showMeta && <p className="note fc-meta">{f.assessable ? `Confidence: ${f.confidence}` : "Unable to assess"}</p>}
      <p className="fc-summary">{f.summary}</p>
      {f.assessable && f.confidence === "low" && (
        <p className="fc-caution">
          <strong>Low confidence:</strong> the frames don&rsquo;t show your mechanics clearly, so treat these points as things to check, not
          certain faults. A clearer side-on video will give firmer feedback.
        </p>
      )}

      {f.assessable ? (
        <>
          <h4>What is working</h4>
          <ul>
            {f.working.map((w, i) => (
              <li key={i}>{w.point}<Frames list={w.frames} /></li>
            ))}
          </ul>

          {f.fixFirst && (
            <>
              <h4>Fix this first</h4>
              <p><strong>{f.fixFirst.issue}</strong><Frames list={f.fixFirst.frames} /></p>
              <p><span className="fc-label">What I see:</span> {f.fixFirst.evidence}</p>
              <p><span className="fc-label">Likely effect:</span> {f.fixFirst.why}</p>
              <p className="fc-cue">Cue: &ldquo;{f.fixFirst.cue}&rdquo;</p>
            </>
          )}

          <h4>Then work on</h4>
          {f.thenWorkOn.length ? (
            <ul>
              {f.thenWorkOn.map((t, i) => (
                <li key={i}>{t.issue} Cue: &ldquo;{t.cue}&rdquo;<Frames list={t.frames} /></li>
              ))}
            </ul>
          ) : (
            <p>Nothing else yet. Get the first fix feeling natural, then film again.</p>
          )}

          {f.drill && drill && (
            <>
              <h4>Try this drill</h4>
              <p>
                <a href={`/#${drillAnchor(drill.id)}`}>{drill.name}</a> <small>({drill.minutes} minutes)</small>. {f.drill.how}
              </p>
            </>
          )}
        </>
      ) : (
        <p className="fc-caution"><strong>Unable to assess:</strong> these frames don&rsquo;t show a throw clearly enough to coach. See the tips below, then try another clip.</p>
      )}

      <details className="fc-areas">
        <summary>What the AI checked, and what it couldn&rsquo;t see</summary>
        <ul>
          {f.areas.map((a) => (
            <li key={a.area}>
              <span className="fc-status" data-status={a.status}>{a.status}</span> <strong>{a.area}:</strong> {a.note}
            </li>
          ))}
        </ul>
      </details>

      <h4>Limits of this analysis</h4>
      <ul className="fc-limits">
        {f.limitations.map((l, i) => <li key={i}>{l}</li>)}
      </ul>
      <p className="note">Automated feedback from still frames. It describes body positions it can see; anything about how the disc flies is a likely effect, not something it watched. It is not a coach watching you in person.</p>
    </div>
  );
}
