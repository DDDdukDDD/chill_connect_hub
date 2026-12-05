import { MASTER_77_PROVINCES } from '@/data/masterHub';
import { cacheManager } from './cache';

/**
 * Province and district of a point or a map place, as our lists name them. From OpenStreetMap through Photon, so they
 * may be stored. Used so nobody has to pick a province by hand and get it wrong (a pin in the sea with "เชียงใหม่", BE-530).
 */
export interface PlaceArea {
  province: string;
  district: string;
}

type Properties = Record<string, string | undefined>;
const plain = (name: string | undefined) => (name ?? '').replace(/^(จังหวัด|อำเภอ|เขต|ตำบล|แขวง|เทศบาล(นคร|เมือง|ตำบล))\s*/, '').trim();

function provinceIn(properties: Properties): string | null {
  for (const raw of [properties.state, properties.city, properties.county]) {
    const name = plain(raw);
    if (/^กรุงเทพ/.test(name)) return 'กรุงเทพฯ';
    if (MASTER_77_PROVINCES.includes(name)) return name;
  }
  return null;
}

export function areaOf(properties: Properties): PlaceArea | null {
  const province = provinceIn(properties);
  if (!province) return null;
  // Bangkok's เขต is the district; elsewhere that field is the ตำบล, and the อำเภอ is the name people know
  const district = province === 'กรุงเทพฯ' ? plain(properties.district) : plain(properties.county) || plain(properties.district);
  return { province, district: district.slice(0, 40) };
}

/** null: nothing is there (open sea, another country). Throws when the map service does not answer */
export async function areaAt(latitude: number, longitude: number): Promise<PlaceArea | null> {
  const lat = latitude.toFixed(4);
  const lng = longitude.toFixed(4);
  return cacheManager.getOrSet(
    `places:area:${lat},${lng}`,
    async () => {
      const res = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&limit=5&radius=5`, { cache: 'no-store', headers: { 'User-Agent': 'Chillwaa/1.0 (place search; https://www.chillwaa.com)' }, signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`Photon ${res.status}`);
      const { features = [] } = (await res.json()) as { features?: { properties?: Properties }[] };
      for (const { properties = {} } of features) {
        const area = properties.countrycode === 'TH' ? areaOf(properties) : null;
        if (area) return area;
      }
      return null;
    },
    { ttlMs: 60 * 60 * 1000, tags: ['places:area'] },
  );
}
