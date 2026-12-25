import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { ChevronDown, ChevronRight, Cloud, LogIn, Plus, Search } from 'lucide-react';
import { GuestDirectoryView } from './components/GuestDirectoryView';
import { RoomCard } from './components/RoomCard';
import { RoomModal } from './components/RoomModal';
import { RoomSettingsModal } from './components/RoomSettingsModal';
import { ShareSyncView } from './components/ShareSyncView';
import { VenueMapView } from './components/VenueMapView';
import { COPY } from './i18n';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  buildRoomsTsv,
  computeRoomState,
  getRoomGuestTotal,
  makeSafeId,
  sanitizeRoomInput,
  sanitizeVenueInput,
  sortRoomsNatural,
  STARTER_ROOMS,
} from './lib/roomUtils';
import {
  ADMIN_EMAIL,
  DEFAULT_EVENT_ID,
  LOCAL_LANG_KEY,
  LOCAL_ROOMS_KEY,
  LOCAL_VENUES_KEY,
  type AppView,
  type ComputedRoomState,
  type EventMember,
  type GuestEntry,
  type Language,
  type MemberRole,
  type RoomCategory,
  type RoomRecord,
  type RoomStateMode,
  type VenueRecord,
} from './types';

function loadLocalRooms(): RoomRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_ROOMS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortRoomsNatural(
      parsed.map((item, idx) => {
        const obj = (item || {}) as Partial<RoomRecord>;
        const clean = sanitizeRoomInput(obj);
        return {
          id: obj.id && typeof obj.id === 'string' ? obj.id : makeSafeId(`local-${idx}`),
          ...clean,
        };
      })
    );
  } catch {
    return [];
  }
}

function loadLocalVenues(): VenueRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_VENUES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item, idx) => {
      const obj = (item || {}) as Partial<VenueRecord>;
      const clean = sanitizeVenueInput(obj);
      return {
        id: obj.id && typeof obj.id === 'string' ? obj.id : makeSafeId(`venue-${idx}`),
        ...clean,
      };
    });
  } catch {
    return [];
  }
}

function loadInitialLang(): Language {
  try {
    return localStorage.getItem(LOCAL_LANG_KEY) === 'en' ? 'en' : 'hi';
  } catch {
    return 'hi';
  }
}

export default function App() {
  const [lang, setLang] = useState<Language>(loadInitialLang);
  const [view, setView] = useState<AppView>('grid');
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState<'all' | ComputedRoomState>('all');
  const [venueFilter, setVenueFilter] = useState<string>('all');

  const [localRooms, setLocalRooms] = useState<RoomRecord[]>(loadLocalRooms);
  const [localVenues, setLocalVenues] = useState<VenueRecord[]>(loadLocalVenues);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeEventId, setActiveEventId] = useState<string | null>(null);
  const [activeEventOwnerId, setActiveEventOwnerId] = useState<string | null>(null);
  const [memberRole, setMemberRole] = useState<'owner' | 'coordinator' | 'viewer' | null>(null);
  const [cloudRooms, setCloudRooms] = useState<RoomRecord[]>([]);
  const [cloudVenues, setCloudVenues] = useState<VenueRecord[]>([]);
  const [members, setMembers] = useState<EventMember[]>([]);
  const [cloudReady, setCloudReady] = useState(false);

  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [editingRoomForSettings, setEditingRoomForSettings] = useState<RoomRecord | null>(null);
  const [bulkAddOpen, setBulkAddOpen] = useState(false);
  const [bulkFrom, setBulkFrom] = useState('101');
  const [bulkTo, setBulkTo] = useState('110');
  const [bulkCapText, setBulkCapText] = useState('4');
  const [bulkBusy, setBulkBusy] = useState(false);

  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const t = COPY[lang];

  const notify = useCallback((msg: string, tone: 'info' | 'error' = 'info') => {
    setToast({ msg, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Listen for Google Maps Platform Demo Key quota exhaustion
  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Persist language preference
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_LANG_KEY, lang);
      document.documentElement.lang = lang;
    } catch {
      // Ignore storage errors
    }
  }, [lang]);

  // Persist local rooms & venues when in local mode
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_ROOMS_KEY, JSON.stringify(localRooms));
    } catch {
      // Ignore storage errors
    }
  }, [localRooms]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_VENUES_KEY, JSON.stringify(localVenues));
    } catch {
      // Ignore storage errors
    }
  }, [localVenues]);

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (current) => {
      setUser(current);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Resolve active Firestore event workspace when user signs in
  useEffect(() => {
    if (!authReady) return;
    if (!user || !user.emailVerified) {
      setActiveEventId(null);
      setActiveEventOwnerId(null);
      setMemberRole(null);
      setCloudRooms([]);
      setCloudVenues([]);
      setMembers([]);
      setCloudReady(false);
      return;
    }

    let cancelled = false;
    const resolveWorkspace = async () => {
      const isAdmin = user.email === ADMIN_EMAIL && user.emailVerified;

      // 1. Admin always uses the shared official wedding workspace
      if (isAdmin) {
        const eventRef = doc(db, 'events', DEFAULT_EVENT_ID);
        try {
          const snap = await getDoc(eventRef);
          if (!snap.exists()) {
            await setDoc(eventRef, {
              title: 'भाविक व रश्मि विवाह',
              ownerId: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            if (!cancelled) {
              setActiveEventId(DEFAULT_EVENT_ID);
              setActiveEventOwnerId(user.uid);
              setMemberRole('owner');
              setCloudReady(true);
            }
          } else {
            const data = snap.data() as { ownerId: string };
            if (!cancelled) {
              setActiveEventId(DEFAULT_EVENT_ID);
              setActiveEventOwnerId(data.ownerId);
              setMemberRole('owner');
              setCloudReady(true);
            }
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `events/${DEFAULT_EVENT_ID}`);
        }
        return;
      }

      // 2. Non-admin: check if explicitly added as a coordinator/viewer of the shared wedding event
      try {
        const memSnap = await getDoc(doc(db, 'events', DEFAULT_EVENT_ID, 'members', user.uid));
        if (memSnap.exists()) {
          const memData = memSnap.data() as { role: MemberRole };
          const evSnap = await getDoc(doc(db, 'events', DEFAULT_EVENT_ID));
          if (evSnap.exists() && !cancelled) {
            setActiveEventId(DEFAULT_EVENT_ID);
            setActiveEventOwnerId((evSnap.data() as { ownerId: string }).ownerId);
            setMemberRole(memData.role);
            setCloudReady(true);
            return;
          }
        }
      } catch {
        // Not a member of the shared event; fall through to personal event workspace
      }

      // 3. Fallback: user's own private cloud workspace
      const personalId = `evt-${user.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)}`;
      const personalRef = doc(db, 'events', personalId);
      try {
        const snap = await getDoc(personalRef);
        if (!snap.exists()) {
          await setDoc(personalRef, {
            title: 'भाविक व रश्मि विवाह',
            ownerId: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        if (!cancelled) {
          setActiveEventId(personalId);
          setActiveEventOwnerId(user.uid);
          setMemberRole('owner');
          setCloudReady(true);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `events/${personalId}`);
      }
    };

    void resolveWorkspace();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Live Firestore subscriptions gated on resolved event workspace
  useEffect(() => {
    if (!authReady || !user || !activeEventId || !cloudReady) return;

    const roomsPath = `events/${activeEventId}/rooms`;
    const roomsQ = query(collection(db, roomsPath), limit(200));
    const unsubRooms = onSnapshot(
      roomsQ,
      (snap) => {
        const loaded: RoomRecord[] = snap.docs.map((d) => {
          const data = d.data() as Partial<RoomRecord>;
          return {
            id: d.id,
            ...sanitizeRoomInput(data),
            ownerId: data.ownerId,
          };
        });
        setCloudRooms(sortRoomsNatural(loaded));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, roomsPath);
      }
    );

    const venuesPath = `events/${activeEventId}/venues`;
    const venuesQ = query(collection(db, venuesPath), limit(50));
    const unsubVenues = onSnapshot(
      venuesQ,
      (snap) => {
        const loaded: VenueRecord[] = snap.docs.map((d) => {
          const data = d.data() as Partial<VenueRecord>;
          return {
            id: d.id,
            ...sanitizeVenueInput(data),
            ownerId: data.ownerId,
          };
        });
        setCloudVenues(loaded);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, venuesPath);
      }
    );

    let unsubMembers: (() => void) | undefined;
    if (memberRole === 'owner') {
      const membersPath = `events/${activeEventId}/members`;
      const membersQ = query(collection(db, membersPath), limit(50));
      unsubMembers = onSnapshot(
        membersQ,
        (snap) => {
          setMembers(
            snap.docs.map((d) => {
              const data = d.data() as EventMember;
              return {
                uid: d.id,
                role: data.role,
                label: data.label || '',
                addedBy: data.addedBy || '',
              };
            })
          );
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, membersPath);
        }
      );
    }

    return () => {
      unsubRooms();
      unsubVenues();
      unsubMembers?.();
    };
  }, [authReady, user, activeEventId, cloudReady, memberRole]);

  const isCloudActive = Boolean(user && activeEventId && cloudReady);
  const readOnly = isCloudActive && memberRole === 'viewer';
  const canManageMembers = isCloudActive && memberRole === 'owner';

  const rooms = isCloudActive ? cloudRooms : localRooms;
  const venues = isCloudActive ? cloudVenues : localVenues;

  const venueNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    venues.forEach((v) => {
      map[v.id] = v.name;
    });
    return map;
  }, [venues]);

  const stats = useMemo(() => {
    let free = 0;
    let partial = 0;
    let full = 0;
    let totalGuests = 0;
    let totalCapacity = 0;
    for (const r of rooms) {
      const st = computeRoomState(r);
      if (st === 'free') free += 1;
      else if (st === 'partial') partial += 1;
      else full += 1;
      totalGuests += getRoomGuestTotal(r);
      totalCapacity += Number(r.capacity) || 2;
    }
    return {
      totalRooms: rooms.length,
      free,
      partial,
      full,
      totalGuests,
      vacantBeds: Math.max(0, totalCapacity - totalGuests),
    };
  }, [rooms]);

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rooms.filter((r) => {
      const st = computeRoomState(r);
      if (stateFilter !== 'all' && st !== stateFilter) return false;
      if (venueFilter !== 'all' && r.venueId !== venueFilter) return false;
      if (!q) return true;
      const gText = (r.guests || []).map((g) => `${g.name} ${g.phone}`).join(' ').toLowerCase();
      const vText = (r.venueId ? venueNameMap[r.venueId] || '' : '').toLowerCase();
      return `${r.room} ${r.category} ${r.note || ''} ${vText} ${gText}`.toLowerCase().includes(q);
    });
  }, [rooms, search, stateFilter, venueFilter, venueNameMap]);

  const activeRoom = activeRoomId ? rooms.find((r) => r.id === activeRoomId) || null : null;

  // ---------- Mutations ----------
  const handleSaveRoomGuests = async (
    roomId: string,
    stateMode: RoomStateMode,
    guests: GuestEntry[],
    capacity?: number
  ) => {
    if (readOnly) {
      notify(t.toastReadOnly, 'error');
      return;
    }
    const validCap =
      typeof capacity === 'number' && Number.isFinite(capacity) && capacity >= 1 && capacity <= 50
        ? Math.round(capacity)
        : undefined;
    if (isCloudActive && activeEventId) {
      const path = `events/${activeEventId}/rooms/${roomId}`;
      try {
        await updateDoc(doc(db, 'events', activeEventId, 'rooms', roomId), {
          stateMode,
          guests,
          ...(validCap !== undefined ? { capacity: validCap } : {}),
          updatedAt: serverTimestamp(),
        });
        notify(t.toastRoomSaved);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
      return;
    }
    setLocalRooms((prev) =>
      prev.map((r) =>
        r.id === roomId
          ? { ...r, stateMode, guests, ...(validCap !== undefined ? { capacity: validCap } : {}) }
          : r
      )
    );
    notify(t.toastRoomSaved);
  };

  const handleBulkAddRooms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) {
      notify(t.toastReadOnly, 'error');
      return;
    }
    const startNum = parseInt(bulkFrom.trim(), 10);
    const endNum = parseInt(bulkTo.trim(), 10);
    const capNum = parseInt(bulkCapText.trim(), 10);
    if (!Number.isFinite(startNum) || !Number.isFinite(endNum) || endNum < startNum) {
      notify(
        lang === 'hi' ? 'सही रूम रेंज लिखें (जैसे 101 से 110)।' : 'Enter a valid range (e.g. 101 to 110).',
        'error'
      );
      return;
    }
    if (!Number.isFinite(capNum) || capNum < 1 || capNum > 50) {
      notify(
        lang === 'hi' ? 'क्षमता 1 से 50 के बीच लिखें।' : 'Enter capacity between 1 and 50.',
        'error'
      );
      return;
    }
    const count = Math.min(40, endNum - startNum + 1);
    const existingSet = new Set(rooms.map((r) => r.room.trim().toLowerCase()));
    const toCreate: Array<Omit<RoomRecord, 'id' | 'ownerId'>> = [];
    for (let i = 0; i < count; i += 1) {
      const no = String(startNum + i);
      if (existingSet.has(no.toLowerCase())) continue;
      toCreate.push({
        room: no,
        category: 'Normal',
        capacity: capNum,
        note: '',
        venueId: '',
        stateMode: 'auto',
        guests: [],
      });
    }
    if (toCreate.length === 0) {
      notify(
        lang === 'hi' ? 'इस रेंज के सभी कमरे पहले से जुड़े हैं।' : 'All rooms in this range already exist.'
      );
      return;
    }
    setBulkBusy(true);
    try {
      if (isCloudActive && activeEventId && activeEventOwnerId) {
        const batch = writeBatch(db);
        for (const item of toCreate) {
          const id = makeSafeId('rm');
          batch.set(doc(db, 'events', activeEventId, 'rooms', id), {
            ...item,
            ownerId: activeEventOwnerId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } else {
        setLocalRooms((prev) =>
          sortRoomsNatural([
            ...prev,
            ...toCreate.map((item, idx) => ({ id: makeSafeId(`rm-${idx}`), ...item })),
          ])
        );
      }
      notify(
        lang === 'hi'
          ? `${toCreate.length} नए कमरे जोड़ दिए गए।`
          : `Added ${toCreate.length} new rooms.`
      );
      setBulkAddOpen(false);
    } catch (err) {
      if (isCloudActive && activeEventId) {
        handleFirestoreError(err, OperationType.WRITE, `events/${activeEventId}/rooms`);
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const handleCopyFullList = () => {
    const tsv = buildRoomsTsv(rooms, venueNameMap);
    navigator.clipboard
      ?.writeText(tsv)
      .then(() => notify(t.toastSheetCopied))
      .catch(() => notify(t.toastSheetCopied));
  };

  const handleSaveRoomSettings = async (
    data: { room: string; category: RoomCategory; capacity: number; note: string; venueId: string },
    existingId?: string
  ) => {
    if (readOnly) {
      notify(t.toastReadOnly, 'error');
      return;
    }
    if (isCloudActive && activeEventId && activeEventOwnerId) {
      if (existingId) {
        const path = `events/${activeEventId}/rooms/${existingId}`;
        try {
          await updateDoc(doc(db, 'events', activeEventId, 'rooms', existingId), {
            room: data.room,
            category: data.category,
            capacity: data.capacity,
            note: data.note,
            venueId: data.venueId,
            updatedAt: serverTimestamp(),
          });
          notify(t.toastRoomSaved);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      } else {
        const newId = makeSafeId('rm');
        const path = `events/${activeEventId}/rooms/${newId}`;
        try {
          await setDoc(doc(db, 'events', activeEventId, 'rooms', newId), {
            ...data,
            stateMode: 'auto',
            guests: [],
            ownerId: activeEventOwnerId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          notify(t.toastRoomSaved);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
      return;
    }

    if (existingId) {
      setLocalRooms((prev) =>
        sortRoomsNatural(prev.map((r) => (r.id === existingId ? { ...r, ...data } : r)))
      );
    } else {
      setLocalRooms((prev) =>
        sortRoomsNatural([
          ...prev,
          { id: makeSafeId('rm'), ...data, stateMode: 'auto', guests: [] },
        ])
      );
    }
    notify(t.toastRoomSaved);
  };

  const handleDeleteRoom = async (roomId: string) => {
    if (readOnly) {
      notify(t.toastReadOnly, 'error');
      return;
    }
    if (isCloudActive && activeEventId) {
      const path = `events/${activeEventId}/rooms/${roomId}`;
      try {
        await deleteDoc(doc(db, 'events', activeEventId, 'rooms', roomId));
        if (activeRoomId === roomId) setActiveRoomId(null);
        notify(t.toastRoomDeleted);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
      return;
    }
    setLocalRooms((prev) => prev.filter((r) => r.id !== roomId));
    if (activeRoomId === roomId) setActiveRoomId(null);
    notify(t.toastRoomDeleted);
  };

  const handleLoadStarterRooms = async () => {
    if (readOnly) return;
    if (isCloudActive && activeEventId && activeEventOwnerId) {
      const batch = writeBatch(db);
      for (const sr of STARTER_ROOMS) {
        const newId = makeSafeId('rm');
        batch.set(doc(db, 'events', activeEventId, 'rooms', newId), {
          ...sr,
          ownerId: activeEventOwnerId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
        notify(t.toastRoomSaved);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `events/${activeEventId}/rooms`);
      }
      return;
    }
    setLocalRooms(
      sortRoomsNatural(STARTER_ROOMS.map((sr, i) => ({ id: makeSafeId(`rm-${i}`), ...sr })))
    );
    notify(t.toastRoomSaved);
  };

  const handleUploadLocalToCloud = async () => {
    if (!isCloudActive || !activeEventId || !activeEventOwnerId || readOnly) return;
    const batch = writeBatch(db);
    for (const r of localRooms) {
      const clean = sanitizeRoomInput(r);
      const id = makeSafeId('rm');
      batch.set(doc(db, 'events', activeEventId, 'rooms', id), {
        ...clean,
        ownerId: activeEventOwnerId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const v of localVenues) {
      const clean = sanitizeVenueInput(v);
      const id = makeSafeId('vn');
      batch.set(doc(db, 'events', activeEventId, 'venues', id), {
        ...clean,
        ownerId: activeEventOwnerId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      notify(lang === 'hi' ? 'लोकल डेटा क्लाउड में सहेज दिया गया।' : 'Local data synced to cloud.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `events/${activeEventId}/rooms`);
    }
  };

  const handleImportRooms = async (imported: RoomRecord[]) => {
    if (readOnly) {
      notify(t.toastReadOnly, 'error');
      return;
    }
    if (isCloudActive && activeEventId && activeEventOwnerId) {
      const batch = writeBatch(db);
      for (const r of imported.slice(0, 100)) {
        const clean = sanitizeRoomInput(r);
        batch.set(doc(db, 'events', activeEventId, 'rooms', makeSafeId('imp')), {
          ...clean,
          ownerId: activeEventOwnerId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `events/${activeEventId}/rooms`);
      }
      return;
    }
    setLocalRooms(sortRoomsNatural(imported));
  };

  const handleAddVenue = async (venue: Omit<VenueRecord, 'id' | 'ownerId'>) => {
    if (readOnly) {
      notify(t.toastReadOnly, 'error');
      return;
    }
    const clean = sanitizeVenueInput(venue);
    if (isCloudActive && activeEventId && activeEventOwnerId) {
      const id = makeSafeId('vn');
      const path = `events/${activeEventId}/venues/${id}`;
      try {
        await setDoc(doc(db, 'events', activeEventId, 'venues', id), {
          ...clean,
          ownerId: activeEventOwnerId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        notify(t.toastVenueAdded);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
      return;
    }
    setLocalVenues((prev) => [...prev, { id: makeSafeId('vn'), ...clean }]);
    notify(t.toastVenueAdded);
  };

  const handleDeleteVenue = async (venueId: string) => {
    if (readOnly) {
      notify(t.toastReadOnly, 'error');
      return;
    }
    if (isCloudActive && activeEventId) {
      const path = `events/${activeEventId}/venues/${venueId}`;
      try {
        await deleteDoc(doc(db, 'events', activeEventId, 'venues', venueId));
        if (venueFilter === venueId) setVenueFilter('all');
        notify(t.toastVenueRemoved);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
      return;
    }
    setLocalVenues((prev) => prev.filter((v) => v.id !== venueId));
    if (venueFilter === venueId) setVenueFilter('all');
    notify(t.toastVenueRemoved);
  };

  const handleAddMember = async (uid: string, label: string, role: MemberRole) => {
    if (!canManageMembers || !activeEventId || !user) return;
    const path = `events/${activeEventId}/members/${uid}`;
    try {
      await setDoc(doc(db, 'events', activeEventId, 'members', uid), {
        uid,
        role,
        label,
        addedBy: user.uid,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleRemoveMember = async (uid: string) => {
    if (!canManageMembers || !activeEventId) return;
    const path = `events/${activeEventId}/members/${uid}`;
    try {
      await deleteDoc(doc(db, 'events', activeEventId, 'members', uid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleSignIn = () => {
    void signInWithGoogle().catch((err) => {
      console.error('Sign in failed:', err);
      notify(
        lang === 'hi' ? 'साइन इन पूरा नहीं हो सका।' : 'Unable to complete sign-in.',
        'error'
      );
    });
  };

  const handleSignOut = () => {
    void signOutUser().catch((err) => console.error('Sign out failed:', err));
  };

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'grid', label: t.navGrid },
    { id: 'map', label: t.navMap },
    { id: 'guests', label: t.navGuests },
    { id: 'sync', label: t.navSync },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#fcfaf9] text-[#231117]">
      {/* Mandatory Demo Key Quota Banner */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-stone-200 sticky top-0 z-40">
        <div className="max-w-[1040px] mx-auto px-4 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setView('grid')}
            className="text-lg font-bold tracking-tight text-[#231117] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.brand}
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  view === item.id
                    ? 'border-[#231117] text-[#231117] font-semibold'
                    : 'border-transparent text-stone-600 hover:text-[#231117] hover:border-stone-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            disabled={readOnly}
            onClick={() => {
              setEditingRoomForSettings(null);
              setSettingsModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#231117] text-white hover:bg-[#3a1d26] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.addRoom.replace(/^\+\s*/, '')}</span>
          </button>
        </div>

        {/* Compact Mobile Navigation Row */}
        <nav className="flex md:hidden items-center gap-5 px-4 h-10 border-t border-stone-100 overflow-x-auto text-xs font-medium">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`h-full whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                view === item.id
                  ? 'border-[#231117] text-[#231117] font-semibold'
                  : 'border-transparent text-stone-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1040px] w-full mx-auto px-4 py-4 space-y-3.5">
        {/* Compact Summary Header matching screenshot */}
        <section className="flex items-start justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h1 className="text-[15px] font-medium text-stone-600 tabular-nums">
              {t.totalRooms} <strong className="text-[#231117] font-semibold">{stats.totalRooms}</strong>,{' '}
              {t.totalGuests} <strong className="text-[#231117] font-semibold">{stats.totalGuests}</strong>
            </h1>
            <p className="text-[13px] text-stone-500">
              {isCloudActive ? t.cloudMode : t.localMode}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-0.5 p-0.5 bg-stone-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setLang('hi')}
                className={`px-2 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  lang === 'hi' ? 'bg-white text-[#231117] shadow-xs' : 'text-stone-600 hover:text-[#231117]'
                }`}
              >
                हिंदी
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  lang === 'en' ? 'bg-white text-[#231117] shadow-xs' : 'text-stone-600 hover:text-[#231117]'
                }`}
              >
                EN
              </button>
            </div>

            {!user ? (
              <button
                type="button"
                onClick={handleSignIn}
                title={t.signIn}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-stone-200 bg-white text-stone-800 hover:bg-stone-50 cursor-pointer whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t.signIn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setView('sync')}
                title={t.cloudMode}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
              >
                <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{lang === 'hi' ? 'सिंक चालू' : 'Synced'}</span>
              </button>
            )}
          </div>
        </section>

        {/* Search Input (Grid & Guests views) */}
        {(view === 'grid' || view === 'guests') && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search
                  className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-stone-300 bg-white text-[#231117] placeholder:text-stone-400"
                />
              </div>

              {view === 'grid' && venues.length > 0 && (
                <select
                  value={venueFilter}
                  onChange={(e) => setVenueFilter(e.target.value)}
                  aria-label={t.allVenues}
                  className="px-3 py-2.5 text-xs font-medium rounded-xl border border-stone-300 bg-white text-stone-800"
                >
                  <option value="all">{t.allVenues}</option>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* 4 Solid-Color Interactive Filter Buttons matching screenshot */}
            {view === 'grid' && (
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setStateFilter('all')}
                  className={`py-2.5 px-1.5 rounded-xl text-xs sm:text-sm font-semibold tabular-nums transition-all cursor-pointer whitespace-nowrap bg-white text-[#231117] ${
                    stateFilter === 'all'
                      ? 'border-2 border-[#231117]'
                      : 'border border-stone-300 hover:border-stone-500'
                  }`}
                >
                  {t.allRooms} {stats.totalRooms}
                </button>
                <button
                  type="button"
                  onClick={() => setStateFilter('free')}
                  className={`py-2.5 px-1.5 rounded-xl text-xs sm:text-sm font-semibold tabular-nums transition-all cursor-pointer whitespace-nowrap bg-[#007a3d] text-white ${
                    stateFilter === 'free'
                      ? 'ring-2 ring-offset-2 ring-[#231117]'
                      : 'hover:bg-[#006633]'
                  }`}
                >
                  {t.freeOnly} {stats.free}
                </button>
                <button
                  type="button"
                  onClick={() => setStateFilter('partial')}
                  className={`py-2.5 px-1.5 rounded-xl text-xs sm:text-sm font-semibold tabular-nums transition-all cursor-pointer whitespace-nowrap bg-[#ffa000] text-[#1f1300] ${
                    stateFilter === 'partial'
                      ? 'ring-2 ring-offset-2 ring-[#231117]'
                      : 'hover:bg-[#eb9300]'
                  }`}
                >
                  {t.partialOnly} {stats.partial}
                </button>
                <button
                  type="button"
                  onClick={() => setStateFilter('full')}
                  className={`py-2.5 px-1.5 rounded-xl text-xs sm:text-sm font-semibold tabular-nums transition-all cursor-pointer whitespace-nowrap bg-[#d90429] text-white ${
                    stateFilter === 'full'
                      ? 'ring-2 ring-offset-2 ring-[#231117]'
                      : 'hover:bg-[#bd0324]'
                  }`}
                >
                  {t.fullOnly} {stats.full}
                </button>
              </div>
            )}
          </section>
        )}

        {/* Active View */}
        {view === 'grid' && (
          <section className="space-y-4 pt-1">
            <h2 className="text-lg font-bold text-[#231117]">{t.roomsHeading}</h2>

            {rooms.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-4">
                <div className="space-y-1.5">
                  <p className="text-base font-semibold text-[#231117]">{t.noRoomsTitle}</p>
                  <p className="text-sm text-stone-500 max-w-md mx-auto">{t.noRoomsDesc}</p>
                </div>
                {!readOnly && (
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRoomForSettings(null);
                        setSettingsModalOpen(true);
                      }}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#231117] text-white hover:bg-[#3a1d26] cursor-pointer whitespace-nowrap"
                    >
                      {t.addRoom}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLoadStarterRooms()}
                      className="px-4 py-2 text-xs font-semibold rounded-lg border border-stone-300 bg-white text-[#231117] hover:bg-stone-50 cursor-pointer whitespace-nowrap"
                    >
                      {t.loadStarterRooms}
                    </button>
                  </div>
                )}
              </div>
            ) : filteredRooms.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-3">
                <p className="text-sm text-stone-600">{t.noFilterMatches}</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStateFilter('all');
                    setVenueFilter('all');
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-stone-300 bg-white text-[#231117] hover:bg-stone-50 cursor-pointer"
                >
                  {t.resetFilters}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2.5">
                {filteredRooms.map((room) => (
                  <RoomCard
                    key={room.id}
                    room={room}
                    venueName={room.venueId ? venueNameMap[room.venueId] : undefined}
                    lang={lang}
                    onOpen={(r) => setActiveRoomId(r.id)}
                  />
                ))}
              </div>
            )}

            {/* Collapsible "▸ नए कमरे जोड़ें" section matching screenshot */}
            {!readOnly && (
              <div className="pt-2 space-y-3">
                <button
                  type="button"
                  onClick={() => setBulkAddOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#231117] hover:opacity-75 cursor-pointer"
                >
                  {bulkAddOpen ? (
                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{t.addRoomsToggle}</span>
                </button>

                {bulkAddOpen && (
                  <form
                    onSubmit={(e) => void handleBulkAddRooms(e)}
                    className="bg-white border border-stone-200 rounded-xl p-4 space-y-3.5"
                  >
                    <div className="text-xs font-semibold text-stone-600">{t.quickRangeHint}</div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={bulkFrom}
                        onChange={(e) => setBulkFrom(e.target.value.replace(/\D/g, '').slice(0, 5))}
                        placeholder={t.fromRoomLabel}
                        className="px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-stone-300 bg-white text-[#231117]"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={bulkTo}
                        onChange={(e) => setBulkTo(e.target.value.replace(/\D/g, '').slice(0, 5))}
                        placeholder={t.toRoomLabel}
                        className="px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-stone-300 bg-white text-[#231117]"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={bulkCapText}
                        onChange={(e) => setBulkCapText(e.target.value.replace(/\D/g, '').slice(0, 2))}
                        placeholder={t.capacityLabel}
                        className="col-span-2 sm:col-span-1 px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-stone-300 bg-white text-[#231117]"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setBulkCapText(String(n))}
                          className={`w-9 h-9 rounded-lg text-xs font-mono font-semibold border cursor-pointer ${
                            bulkCapText === String(n)
                              ? 'bg-[#231117] text-white border-[#231117]'
                              : 'bg-white text-stone-800 border-stone-300 hover:bg-stone-50'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                      <button
                        type="submit"
                        disabled={bulkBusy}
                        className="ml-auto px-4 py-2 text-xs font-semibold rounded-lg bg-[#231117] text-white hover:bg-[#3a1d26] cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {t.addRangeBtn}
                      </button>
                    </div>
                  </form>
                )}

                <button
                  type="button"
                  onClick={handleCopyFullList}
                  className="w-full py-3.5 px-4 rounded-xl border border-stone-300 bg-white text-sm font-semibold text-[#231117] hover:bg-stone-50 transition-colors cursor-pointer"
                >
                  {t.copySheetBtn}
                </button>
              </div>
            )}
          </section>
        )}

        {view === 'map' && (
          <VenueMapView
            venues={venues}
            rooms={rooms}
            lang={lang}
            readOnly={readOnly}
            onAddVenue={handleAddVenue}
            onDeleteVenue={handleDeleteVenue}
            onNotify={notify}
          />
        )}

        {view === 'guests' && (
          <GuestDirectoryView
            rooms={rooms}
            venues={venues}
            search={search}
            lang={lang}
            onSelectRoom={(r) => setActiveRoomId(r.id)}
          />
        )}

        {view === 'sync' && (
          <ShareSyncView
            rooms={rooms}
            venues={venues}
            lang={lang}
            user={user}
            isCloudActive={isCloudActive}
            canManageMembers={canManageMembers}
            readOnly={readOnly}
            hasLocalRoomsToUpload={
              isCloudActive && (localRooms.length > 0 || localVenues.length > 0) && cloudRooms.length === 0
            }
            members={members}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onUploadLocalToCloud={handleUploadLocalToCloud}
            onImportRooms={handleImportRooms}
            onAddMember={handleAddMember}
            onRemoveMember={handleRemoveMember}
            onNotify={notify}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="max-w-[1280px] w-full mx-auto px-4 md:px-6 py-5 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 mt-6">
        <span>{t.brand} · {lang === 'hi' ? 'विवाह आवास प्रबंधन' : 'Wedding Accommodation'}</span>
        <span>{isCloudActive ? t.cloudMode : t.localMode}</span>
      </footer>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-[70] px-4 py-2.5 rounded-lg text-xs font-medium shadow-md border ${
            toast.tone === 'error'
              ? 'bg-red-900 text-white border-red-800'
              : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Edit Room Guests Modal */}
      {activeRoom && (
        <RoomModal
          room={activeRoom}
          venues={venues}
          lang={lang}
          readOnly={readOnly}
          onClose={() => setActiveRoomId(null)}
          onSave={handleSaveRoomGuests}
          onOpenSettings={() => {
            setEditingRoomForSettings(activeRoom);
            setSettingsModalOpen(true);
          }}
        />
      )}

      {/* Add / Edit Room Settings Modal */}
      {settingsModalOpen && (
        <RoomSettingsModal
          room={editingRoomForSettings}
          venues={venues}
          lang={lang}
          onClose={() => {
            setSettingsModalOpen(false);
            setEditingRoomForSettings(null);
          }}
          onSave={handleSaveRoomSettings}
          onDelete={handleDeleteRoom}
        />
      )}
    </div>
  );
}
