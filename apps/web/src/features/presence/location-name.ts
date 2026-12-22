const regions = new Map<string, Intl.DisplayNames>();

export function cityName({ city, region }: { city: string; region?: string }) {
  return region ? `${city}, ${region}` : city;
}

export function countryName(country: string, locale: string) {
  if (!Intl.DisplayNames) return country;
  let names = regions.get(locale);
  if (!names) {
    names = new Intl.DisplayNames(locale, { type: "region", fallback: "none" });
    regions.set(locale, names);
  }
  return names.of(country) ?? country;
}
