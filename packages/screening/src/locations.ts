export type Location = {
  city: string;
  country: "MX" | "ES";
  sites: number;
  aliases: string[];
};

/** 27 sites in Mexico and 18 in Spain. */
export const LOCATIONS: Location[] = [
  { city: "Ciudad de México", country: "MX", sites: 8, aliases: ["cdmx", "df", "ciudad de mexico", "mexico"] },
  { city: "Guadalajara", country: "MX", sites: 4, aliases: ["guadalajara", "gdl"] },
  { city: "Monterrey", country: "MX", sites: 4, aliases: ["monterrey", "mty"] },
  { city: "Puebla", country: "MX", sites: 3, aliases: ["puebla"] },
  { city: "Mérida", country: "MX", sites: 2, aliases: ["merida"] },
  { city: "Querétaro", country: "MX", sites: 2, aliases: ["queretaro", "qro"] },
  { city: "Tijuana", country: "MX", sites: 2, aliases: ["tijuana", "tj"] },
  { city: "León", country: "MX", sites: 2, aliases: ["leon"] },
  { city: "Madrid", country: "ES", sites: 6, aliases: ["madrid"] },
  { city: "Barcelona", country: "ES", sites: 4, aliases: ["barcelona", "bcn"] },
  { city: "Valencia", country: "ES", sites: 3, aliases: ["valencia"] },
  { city: "Sevilla", country: "ES", sites: 2, aliases: ["sevilla", "seville"] },
  { city: "Málaga", country: "ES", sites: 2, aliases: ["malaga"] },
  { city: "Bilbao", country: "ES", sites: 1, aliases: ["bilbao"] },
];

export const SITE_COUNT = LOCATIONS.reduce((sum, location) => sum + location.sites, 0);

export function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function distance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
    }
  }
  return rows[a.length][b.length];
}

export function matchZone(raw: string): { city: string; country: "MX" | "ES" } | null {
  const text = fold(raw);
  if (!text) return null;
  for (const location of LOCATIONS) {
    for (const alias of location.aliases) {
      if (text === alias || text.includes(alias)) {
        return { city: location.city, country: location.country };
      }
      if (alias.length >= 6 && distance(text, alias) <= 2) {
        return { city: location.city, country: location.country };
      }
    }
  }
  const tokens = text.split(" ").filter((token) => token.length >= 6);
  for (const token of tokens) {
    for (const location of LOCATIONS) {
      for (const alias of location.aliases) {
        if (alias.length >= 6 && distance(token, alias) <= 2) {
          return { city: location.city, country: location.country };
        }
      }
    }
  }
  return null;
}
