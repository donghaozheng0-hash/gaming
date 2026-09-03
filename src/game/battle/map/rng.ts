export const MAP_RNG_DOMAINS = [
  "mapFamily",
  "pathTopology",
  "obstacleLayout",
  "transform",
  "slot",
  "leyline",
  "specialLayer",
] as const;

export type MapRngDomain = (typeof MAP_RNG_DOMAINS)[number];

export const MAP_RNG_DOMAIN_SALTS: Readonly<Record<MapRngDomain, number>> = {
  mapFamily: 1296454221, // iso-ok: map RNG domain salt
  pathTopology: 0, // iso-ok: map RNG domain salt
  obstacleLayout: 1329746772, // iso-ok: map RNG domain salt
  transform: 1414680147, // iso-ok: map RNG domain salt
  slot: 1831565813, // iso-ok: map RNG domain salt
  leyline: 1279613260, // iso-ok: map RNG domain salt
  specialLayer: 1397769036, // iso-ok: map RNG domain salt
};

export function deriveMapDomainSeed(rootSeed: number, domain: MapRngDomain): number {
  if (!Number.isSafeInteger(rootSeed)) {
    throw new Error("map root seed must be a safe integer");
  }
  return (rootSeed + MAP_RNG_DOMAIN_SALTS[domain]) >>> 0;
}

export function createMapDomainRng(rootSeed: number, domain: MapRngDomain): () => number {
  return createRng(deriveMapDomainSeed(rootSeed, domain));
}

export function createRng(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) | 0; // iso-ok: PRNG 结构常数
    let mixed = Math.imul(state ^ (state >>> 15), state | 1); // iso-ok: PRNG 结构常数
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61); // iso-ok: PRNG 结构常数
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296; // iso-ok: PRNG 结构常数
  };
}
