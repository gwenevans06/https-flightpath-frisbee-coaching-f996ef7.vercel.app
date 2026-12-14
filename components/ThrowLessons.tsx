import "server-only";
import { THROWS, type ThrowInfo, type Tip } from "@/lib/lessons";
import { canAccess, type Membership, type Tier } from "@/lib/membership";
import ThrowTabs from "./ThrowTabs";

/*
 * Server component: builds each throw's panel for THIS visitor.
 * Paid sections are only rendered (and so only sent to the browser) when the
 * visitor's membership allows them. Locked sections send just the title, the
 * teaser and an upgrade button.
 */

function Tips({ items }: { items: Tip[] }) {
  return (
    <ul>
      {items.map((t) => (
        <li key={t.label}>
          <strong>{t.label}</strong> {t.text}
        </li>
      ))}
    </ul>
  );
}

function LessonLevel({
  need,
  membership,
  title,
  teaser,
  unlockLabel,
  content,
}: {
  need: Tier;
  membership: Membership;
  title: string;
  teaser: string;
  unlockLabel: string;
  /** Only called when the visitor is allowed to see it. */
  content: () => React.ReactNode;
}) {
  const open = canAccess(membership, need);
  return (
    <div className={open ? "level open" : "level"} data-need={need}>
      <header>
        <h3>{title}</h3>
        <span className="badge">{open ? "Unlocked" : "Locked"}</span>
      </header>
      <p className="teaser">{teaser}</p>
      {open ? (
        <div className="content">{content()}</div>
      ) : (
        <p className="gate">
          <a className="btn" href="#membership">
            {unlockLabel}
          </a>
          {!membership.signedIn && (
            <span className="gatelogin">
              Already a member? <a href="/login">Log in</a>
            </span>
          )}
        </p>
      )}
    </div>
  );
}

function Panel({ t, membership }: { t: ThrowInfo; membership: Membership }) {
  return (
    <>
      <div>
        <h3>Grip</h3>
        <p>{t.grip}</p>
        <div className="mistake">
          <strong>Common mistake:</strong> {t.mistake}
        </div>
      </div>
      <div>
        <h3>Cues</h3>
        <ol>
          {t.cues.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ol>
      </div>
      <div className="levels">
        <LessonLevel
          need={2}
          membership={membership}
          title="Level 2: Player"
          teaser={t.player.teaser}
          unlockLabel="Unlock with Player"
          content={() => (
            <>
              <div>
                <h4>Fix the fault</h4>
                <Tips items={t.player.fixes} />
              </div>
              <div>
                <h4>Four-week plan</h4>
                <ol>
                  {t.player.plan.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ol>
              </div>
            </>
          )}
        />
        <LessonLevel
          need={3}
          membership={membership}
          title="Level 3: Pro"
          teaser={t.pro.teaser}
          unlockLabel="Unlock with Pro"
          content={() => (
            <>
              <div>
                <h4>Go further</h4>
                <Tips items={t.pro.further} />
              </div>
              <div>
                <h4>Coach review</h4>
                <p>{`Send me a video of your ${t.id} and I will review it and tell you the one thing to change first.`}</p>
              </div>
            </>
          )}
        />
      </div>
    </>
  );
}

export default function ThrowLessons({ membership }: { membership: Membership }) {
  return (
    <ThrowTabs
      tabs={THROWS.map((t) => ({ id: t.id, name: t.name }))}
      panels={THROWS.map((t) => (
        <Panel key={t.id} t={t} membership={membership} />
      ))}
    />
  );
}
