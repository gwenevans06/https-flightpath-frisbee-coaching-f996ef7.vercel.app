"use client";

import { createContext, useContext } from "react";

/**
 * The visitor's membership tier (1 = Visitor, 2 = Player, 3 = Pro), decided on the
 * server from their account and passed down here so browser-side parts (like the
 * AI form check panel) can show the right state. It is display-only: any paid
 * feature must also check the membership on the server.
 */
export type Tier = 1 | 2 | 3;

const TierContext = createContext<{ tier: Tier; signedIn: boolean }>({ tier: 1, signedIn: false });

export function TierProvider({ tier, signedIn, children }: { tier: Tier; signedIn: boolean; children: React.ReactNode }) {
  return <TierContext.Provider value={{ tier, signedIn }}>{children}</TierContext.Provider>;
}

export function useTier() {
  return useContext(TierContext);
}
