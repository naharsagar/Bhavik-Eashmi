import { MessageCircle, Phone, Star } from 'lucide-react';
import { COPY } from '../i18n';
import { buildWhatsAppUrl, cleanPhone, getRoomGuestTotal } from '../lib/roomUtils';
import type { GuestEntry, Language, RoomRecord, VenueRecord } from '../types';

interface GuestDirectoryViewProps {
  rooms: RoomRecord[];
  venues: VenueRecord[];
  search: string;
  lang: Language;
  onSelectRoom: (room: RoomRecord) => void;
}

interface FlatGuestRow {
  room: RoomRecord;
  guest: GuestEntry;
  venueName: string;
  totalInRoom: number;
}

export function GuestDirectoryView({
  rooms,
  venues,
  search,
  lang,
  onSelectRoom,
}: GuestDirectoryViewProps) {
  const t = COPY[lang];
  const venueMap: Record<string, string> = {};
  venues.forEach((v) => {
    venueMap[v.id] = v.name;
  });

  const q = search.trim().toLowerCase();
  const rows: FlatGuestRow[] = [];

  for (const room of rooms) {
    const venueName = room.venueId ? venueMap[room.venueId] || '' : '';
    const totalInRoom = getRoomGuestTotal(room);
    for (const guest of room.guests || []) {
      if (q) {
        const hay = `${guest.name} ${guest.phone} ${room.room} ${room.category} ${venueName}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      rows.push({ room, guest, venueName, totalInRoom });
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold text-slate-900">{t.guestDirTitle}</h2>
        <span className="text-xs text-slate-500 tabular-nums">
          {rows.reduce((sum, r) => sum + (Number(r.guest.count) || 0), 0)} {t.guestWord} · {rows.length}{' '}
          {lang === 'hi' ? 'प्रविष्टियाँ' : 'entries'}
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {q ? t.noFilterMatches : t.guestDirEmpty}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">{lang === 'hi' ? 'मेहमान / परिवार' : 'Guest / Family'}</th>
                  <th className="py-3 px-4">{lang === 'hi' ? 'रूम' : 'Room'}</th>
                  <th className="py-3 px-4">{lang === 'hi' ? 'वेन्यू / नोट' : 'Venue / Note'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'hi' ? 'संख्या' : 'Guests'}</th>
                  <th className="py-3 px-4">{lang === 'hi' ? 'फ़ोन' : 'Phone'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'hi' ? 'संपर्क' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {rows.map(({ room, guest, venueName }, idx) => {
                  const phone = cleanPhone(guest.phone);
                  const waHref = buildWhatsAppUrl(
                    phone,
                    guest.name,
                    room.room,
                    room.category,
                    lang,
                    venueName || undefined
                  );
                  return (
                    <tr
                      key={`${room.id}-${idx}`}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3 px-4 font-medium text-slate-900">
                        <button
                          type="button"
                          onClick={() => onSelectRoom(room)}
                          className="inline-flex items-center gap-1.5 text-left hover:underline cursor-pointer"
                        >
                          {guest.primary && (
                            <Star
                              className="w-3.5 h-3.5 fill-amber-500 text-amber-500 shrink-0"
                              aria-label={t.primaryContact}
                            />
                          )}
                          <span>{guest.name || '—'}</span>
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onSelectRoom(room)}
                          className="text-left cursor-pointer hover:underline"
                        >
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {room.room}
                          </span>
                          <span className="text-xs text-slate-500 ml-1.5">{room.category}</span>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {[venueName, room.note].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                        {guest.count}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700">
                        {guest.phone || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {phone ? (
                            <>
                              <a
                                href={`tel:${phone}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                              >
                                <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t.call}</span>
                              </a>
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#166534] text-white hover:bg-[#14532d] whitespace-nowrap"
                              >
                                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t.wa}</span>
                              </a>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
