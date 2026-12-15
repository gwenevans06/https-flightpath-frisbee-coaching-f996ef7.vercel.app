/*
 * FlightPath's drill library: one list, used by the homepage "Drills" section and by the
 * AI form check (which may only recommend drills from this list, linked by id).
 */

export const DRILLS = [
  {
    id: "pivot",
    name: "Pivot drill",
    minutes: 5,
    text: "Stand with your feet shoulder-width apart and take slow backhands at a target 10 meters away. Pivot on the back foot every time. If the disc doesn’t spin cleanly, shorten the reach and slow down.",
  },
  {
    id: "kneeling",
    name: "Kneeling throws",
    minutes: 5,
    text: "Kneel on both knees and throw to a partner 8 meters away. With your legs out of the throw, you can feel how much the wrist and forearm contribute to spin.",
  },
  {
    id: "hyzer-line",
    name: "Hyzer line drill",
    minutes: 10,
    text: "Throw ten backhands at a cone 20 meters away with a slight hyzer, then ten flat. Mark where each one lands. The gap between the two groups shows how much release angle changes your flight.",
  },
  {
    id: "fifteen-meter-catch",
    name: "Fifteen-meter catch",
    minutes: 10,
    text: "Throw twenty discs to a partner at 15 meters, aiming for chest height. Your partner calls out whether each one arrived high, low, or flat. Adjust your release one cue at a time.",
  },
] as const;

export type DrillId = (typeof DRILLS)[number]["id"];
export const DRILL_IDS = DRILLS.map((d) => d.id) as [DrillId, ...DrillId[]];
export const drillAnchor = (id: DrillId) => `drill-${id}`;
export const drillById = (id: string) => DRILLS.find((d) => d.id === id);
