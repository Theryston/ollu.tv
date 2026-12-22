import { z } from "zod";
import { presenceGroupSchema } from "./presence.ts";

// Approximate reference points for manual development scenarios.
type City = { country: string; city: string; latitude: number; longitude: number };
export const simulationCities: Record<string, City> = {
  salvador: { country: "BR", city: "Salvador", latitude: -12.97, longitude: -38.5 },
  "sao-paulo": { country: "BR", city: "São Paulo", latitude: -23.55, longitude: -46.63 },
  rio: { country: "BR", city: "Rio de Janeiro", latitude: -22.91, longitude: -43.17 },
  brasilia: { country: "BR", city: "Brasília", latitude: -15.79, longitude: -47.88 },
  manaus: { country: "BR", city: "Manaus", latitude: -3.12, longitude: -60.02 },
  recife: { country: "BR", city: "Recife", latitude: -8.05, longitude: -34.88 },
  "porto-alegre": { country: "BR", city: "Porto Alegre", latitude: -30.03, longitude: -51.23 },
  "rio-branco": { country: "BR", city: "Rio Branco", latitude: -9.97, longitude: -67.81 },
  "new-york": { country: "US", city: "New York", latitude: 40.71, longitude: -74.01 },
  miami: { country: "US", city: "Miami", latitude: 25.76, longitude: -80.19 },
  chicago: { country: "US", city: "Chicago", latitude: 41.88, longitude: -87.63 },
  "los-angeles": { country: "US", city: "Los Angeles", latitude: 34.05, longitude: -118.24 },
  seattle: { country: "US", city: "Seattle", latitude: 47.61, longitude: -122.33 },
  austin: { country: "US", city: "Austin", latitude: 30.27, longitude: -97.74 },
  denver: { country: "US", city: "Denver", latitude: 39.74, longitude: -104.99 },
  toronto: { country: "CA", city: "Toronto", latitude: 43.65, longitude: -79.38 },
  "mexico-city": { country: "MX", city: "Ciudad de México", latitude: 19.43, longitude: -99.13 },
  bogota: { country: "CO", city: "Bogotá", latitude: 4.71, longitude: -74.07 },
  lima: { country: "PE", city: "Lima", latitude: -12.05, longitude: -77.04 },
  "buenos-aires": { country: "AR", city: "Buenos Aires", latitude: -34.6, longitude: -58.38 },
  lisboa: { country: "PT", city: "Lisboa", latitude: 38.72, longitude: -9.14 },
  london: { country: "GB", city: "London", latitude: 51.51, longitude: -0.13 },
  paris: { country: "FR", city: "Paris", latitude: 48.86, longitude: 2.35 },
  luanda: { country: "AO", city: "Luanda", latitude: -8.84, longitude: 13.23 },
  tokyo: { country: "JP", city: "Tokyo", latitude: 35.68, longitude: 139.69 },
  sydney: { country: "AU", city: "Sydney", latitude: -33.87, longitude: 151.21 },
};

export const simulationLimit = 50;
const location = z.string().min(1).max(40);
export const simulationCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("origin"), location }),
  z.strictObject({
    action: z.literal("add"),
    availability: z.enum(["online", "queued"]).optional(),
    group: presenceGroupSchema,
    locations: z.array(location).min(1).max(simulationLimit),
  }),
  z.strictObject({ action: z.literal("clear") }),
]);
export type SimulationCommand = z.infer<typeof simulationCommandSchema>;
export const simulationResultSchema = z.strictObject({ ok: z.boolean(), count: z.int().min(0).max(simulationLimit) });
