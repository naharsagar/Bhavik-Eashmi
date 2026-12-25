import {
  ID_REGEX,
  LIMITS,
  ROOM_CATEGORIES,
  type ComputedRoomState,
  type GuestEntry,
  type Language,
  type RoomCategory,
  type RoomRecord,
  type RoomStateMode,
  type VenueKind,
  type VenueRecord,
} from '../types';

export function makeSafeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  const raw = `${prefix}-${ts}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return raw.slice(0, 64);
}

export function isValidIdString(id: string): boolean {
  return id.length >= 1 && id.length <= 128 && ID_REGEX.test(id);
}

export function computeRoomState(r: RoomRecord): ComputedRoomState {
  if (r.stateMode && r.stateMode !== 'auto') return r.stateMode;
  const guests = r.guests || [];
  const total = guests.reduce((sum, g) => sum + (Number(g.count) || 0), 0);
  const cap = Number(r.capacity) || 2;
  if (guests.length === 0 && total === 0) return 'free';
  if (total >= cap) return 'full';
  return 'partial';
}

export function getRoomGuestTotal(r: RoomRecord): number {
  return (r.guests || []).reduce((sum, g) => sum + (Number(g.count) || 0), 0);
}

export function getPrimaryGuest(r: RoomRecord): GuestEntry | null {
  const guests = r.guests || [];
  return guests.find((g) => g.primary) || guests[0] || null;
}

export function cleanPhone(phone: string | undefined): string {
  return String(phone || '').replace(/\D/g, '');
}

export function buildWhatsAppUrl(
  phone: string,
  guestName: string,
  roomNo: string,
  category: string,
  lang: Language,
  venueName?: string
): string {
  const clean = cleanPhone(phone);
  if (!clean) return '#';
  const venuePart = venueName ? ` (${venueName})` : '';
  const text =
    lang === 'hi'
      ? `नमस्ते ${guestName || ''} जी, भाविक-रश्मि विवाह में आपका रूम ${roomNo} (${category})${venuePart} है।`
      : `Namaste ${guestName || ''}, your room for Bhavik & Rashmi's wedding is ${roomNo} (${category})${venuePart}.`;
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}

export function sanitizeGuest(g: Partial<GuestEntry>): GuestEntry {
  return {
    name: String(g.name || '').trim().slice(0, LIMITS.guestName),
    count: Math.min(LIMITS.guestMaxPeople, Math.max(0, Math.round(Number(g.count) || 0))),
    phone: String(g.phone || '').trim().slice(0, LIMITS.guestPhone),
    primary: Boolean(g.primary),
  };
}

export function sanitizeGuests(guests: Partial<GuestEntry>[]): GuestEntry[] {
  const filtered = guests
    .map(sanitizeGuest)
    .filter((g) => g.name.length > 0 || g.phone.length > 0)
    .slice(0, LIMITS.guestCountPerRoom);
  if (filtered.length > 0 && !filtered.some((g) => g.primary)) {
    filtered[0].primary = true;
  }
  return filtered;
}

export function normalizeCategory(raw: unknown): RoomCategory {
  if (typeof raw === 'string' && ROOM_CATEGORIES.includes(raw as RoomCategory)) {
    return raw as RoomCategory;
  }
  return 'Normal';
}

export function normalizeStateMode(raw: unknown): RoomStateMode {
  if (raw === 'free' || raw === 'partial' || raw === 'full' || raw === 'auto') return raw;
  return 'auto';
}

export function normalizeVenueKind(raw: unknown): VenueKind {
  if (raw === 'hotel' || raw === 'venue' || raw === 'transport' || raw === 'other') return raw;
  return 'hotel';
}

export function sanitizeRoomInput(input: Partial<RoomRecord>): Omit<RoomRecord, 'id' | 'ownerId'> {
  const rawVenueId = String(input.venueId || '').trim().slice(0, LIMITS.venueId);
  return {
    room: String(input.room || '').trim().slice(0, LIMITS.roomNo) || 'Room',
    category: normalizeCategory(input.category),
    capacity: Math.min(LIMITS.roomMaxCapacity, Math.max(1, Math.round(Number(input.capacity) || 2))),
    note: String(input.note || '').trim().slice(0, LIMITS.roomNote),
    venueId: rawVenueId && isValidIdString(rawVenueId) ? rawVenueId : '',
    stateMode: normalizeStateMode(input.stateMode),
    guests: sanitizeGuests(Array.isArray(input.guests) ? input.guests : []),
  };
}

export function sanitizeVenueInput(input: Partial<VenueRecord>): Omit<VenueRecord, 'id' | 'ownerId'> {
  const latNum = Number(input.lat);
  const lngNum = Number(input.lng);
  return {
    name: String(input.name || '').trim().slice(0, LIMITS.venueName) || 'Venue',
    address: String(input.address || '').trim().slice(0, LIMITS.venueAddress),
    placeId: String(input.placeId || '').trim().slice(0, LIMITS.venuePlaceId),
    lat: Number.isFinite(latNum) ? Math.max(-90, Math.min(90, latNum)) : 0,
    lng: Number.isFinite(lngNum) ? Math.max(-180, Math.min(180, lngNum)) : 0,
    kind: normalizeVenueKind(input.kind),
    note: String(input.note || '').trim().slice(0, LIMITS.venueNote),
  };
}

export function encodeShareCode(rooms: RoomRecord[]): string {
  const compact = rooms.map(({ room, category, capacity, note, venueId, stateMode, guests }) => ({
    room,
    category,
    capacity,
    note,
    venueId,
    stateMode,
    guests,
  }));
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function decodeShareCode(code: string): RoomRecord[] {
  const binary = atob(code.trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const json = new TextDecoder().decode(bytes);
  const parsed: unknown = JSON.parse(json);
  if (!Array.isArray(parsed)) {
    throw new Error('Share code payload is not an array');
  }
  return parsed.slice(0, 200).map((item, idx) => {
    const clean = sanitizeRoomInput((item || {}) as Partial<RoomRecord>);
    return {
      id: makeSafeId(`rm-${idx}`),
      ...clean,
    };
  });
}

export function buildRoomsCsv(rooms: RoomRecord[], venueMap: Record<string, string>): string {
  const escape = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
  const header = ['Room', 'Category', 'Status', 'Capacity', 'Total Guests', 'Venue', 'Note', 'Primary', 'Guest Name', 'Guest Count', 'Phone'];
  const rows: string[] = [header.map(escape).join(',')];

  for (const r of rooms) {
    const st = computeRoomState(r);
    const total = getRoomGuestTotal(r);
    const venueName = r.venueId ? venueMap[r.venueId] || '' : '';
    if (!r.guests || r.guests.length === 0) {
      rows.push([r.room, r.category, st, r.capacity, 0, venueName, r.note, '', '', 0, ''].map(escape).join(','));
    } else {
      for (const g of r.guests) {
        rows.push(
          [
            r.room,
            r.category,
            st,
            r.capacity,
            total,
            venueName,
            r.note,
            g.primary ? 'Yes' : 'No',
            g.name,
            g.count,
            g.phone,
          ]
            .map(escape)
            .join(',')
        );
      }
    }
  }
  return rows.join('\n');
}

export function buildRoomsTsv(rooms: RoomRecord[], venueMap: Record<string, string>): string {
  const cleanCell = (val: string | number) => String(val).replace(/[\t\r\n]+/g, ' ').trim();
  const header = ['रूम', 'कैटेगरी', 'स्थिति', 'मेहमान', 'क्षमता', 'वेन्यू', 'नोट', 'मुख्य संपर्क', 'मेहमान नाम', 'फ़ोन'];
  const lines: string[] = [header.join('\t')];

  for (const r of rooms) {
    const st = computeRoomState(r);
    const stText = st === 'free' ? 'खाली' : st === 'partial' ? 'जगह है' : 'भरे';
    const total = getRoomGuestTotal(r);
    const venueName = r.venueId ? venueMap[r.venueId] || '' : '';
    if (!r.guests || r.guests.length === 0) {
      lines.push([r.room, r.category, stText, total, r.capacity, venueName, r.note, '', '', ''].map(cleanCell).join('\t'));
    } else {
      for (const g of r.guests) {
        lines.push(
          [
            r.room,
            r.category,
            stText,
            g.count,
            r.capacity,
            venueName,
            r.note,
            g.primary ? 'हाँ' : '',
            g.name,
            g.phone,
          ]
            .map(cleanCell)
            .join('\t')
        );
      }
    }
  }
  return lines.join('\n');
}

export function sortRoomsNatural(rooms: RoomRecord[]): RoomRecord[] {
  return [...rooms].sort((a, b) => a.room.localeCompare(b.room, undefined, { numeric: true, sensitivity: 'base' }));
}

export const STARTER_ROOMS: Array<Omit<RoomRecord, 'id' | 'ownerId'>> = Array.from({ length: 10 }, (_, idx) => ({
  room: String(101 + idx),
  category: 'Normal' as RoomCategory,
  capacity: 4,
  note: '',
  venueId: '',
  stateMode: 'auto' as RoomStateMode,
  guests: [],
}));
