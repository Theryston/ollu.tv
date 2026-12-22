import type { CountryRoom } from "@ollu/contracts";

export const earthTexture = "/maps/earth.png";

// The blue channel encodes Brazil below the midpoint and the US above it.
export const roomMask = { BR: -1, US: 1 } satisfies Record<CountryRoom, number>;
