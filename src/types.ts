export type RoomCategory = 'Normal' | 'Deluxe' | 'Suite' | 'Family' | 'VIP';
export type RoomStateMode = 'auto' | 'free' | 'partial' | 'full';
export type ComputedRoomState = 'free' | 'partial' | 'full';
export type VenueKind = 'hotel' | 'venue' | 'transport' | 'other';
export type MemberRole = 'coordinator' | 'viewer';
export type Language = 'hi' | 'en';
export type AppView = 'grid' | 'map' | 'guests' | 'sync';

export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export const LIMITS = {
  eventTitle: 120,
  memberLabel: 80,
  roomNo: 40,
  roomNote: 120,
  venueId: 128,
  guestCountPerRoom: 20,
  guestName: 100,
  guestPhone: 30,
  guestMaxPeople: 50,
  roomMaxCapacity: 50,
  venueName: 120,
  venueAddress: 240,
  venuePlaceId: 200,
  venueNote: 200,
} as const;

export const ROOM_CATEGORIES: RoomCategory[] = ['Normal', 'Deluxe', 'Suite', 'Family', 'VIP'];
export const VENUE_KINDS: VenueKind[] = ['hotel', 'venue', 'transport', 'other'];

export interface GuestEntry {
  name: string;
  count: number;
  phone: string;
  primary: boolean;
}

export interface RoomRecord {
  id: string;
  room: string;
  category: RoomCategory;
  capacity: number;
  note: string;
  venueId: string;
  stateMode: RoomStateMode;
  guests: GuestEntry[];
  ownerId?: string;
}

export interface VenueRecord {
  id: string;
  name: string;
  address: string;
  placeId: string;
  lat: number;
  lng: number;
  kind: VenueKind;
  note: string;
  ownerId?: string;
}

export interface EventMember {
  uid: string;
  role: MemberRole;
  label: string;
  addedBy: string;
}

export const DEFAULT_EVENT_ID = 'bhavik-rashmi-2026';
export const ADMIN_EMAIL = 'sagarnahar@gmail.com';
export const LOCAL_ROOMS_KEY = 'wedding_room_grid_v2';
export const LOCAL_VENUES_KEY = 'wedding_venues_v1';
export const LOCAL_LANG_KEY = 'wedding_lang_v1';
