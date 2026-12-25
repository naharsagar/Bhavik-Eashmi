import { stateLabel } from '../i18n';
import { computeRoomState, getPrimaryGuest, getRoomGuestTotal } from '../lib/roomUtils';
import type { Language, RoomRecord } from '../types';

interface RoomCardProps {
  room: RoomRecord;
  venueName?: string;
  lang: Language;
  onOpen: (room: RoomRecord) => void;
}

const SOLID_TILE = {
  free: 'bg-[#007a3d] text-white hover:bg-[#006633]',
  partial: 'bg-[#ffa000] text-[#1f1300] hover:bg-[#eb9300]',
  full: 'bg-[#d90429] text-white hover:bg-[#bd0324]',
} as const;

export function RoomCard({ room, venueName, lang, onOpen }: RoomCardProps) {
  const st = computeRoomState(room);
  const total = getRoomGuestTotal(room);
  const cap = Number(room.capacity) || 2;
  const primary = getPrimaryGuest(room);
  const titleHint = [
    `${room.room} (${stateLabel(st, lang)})`,
    `${total}/${cap}`,
    primary?.name ? primary.name : '',
    venueName || '',
    room.note || '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <button
      type="button"
      onClick={() => onOpen(room)}
      title={titleHint}
      aria-label={titleHint}
      className={`w-full aspect-[1.08/1] min-h-[76px] rounded-xl px-2 py-3 flex flex-col items-center justify-center gap-0.5 transition-transform active:scale-[0.97] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${SOLID_TILE[st]}`}
    >
      <span className="text-lg sm:text-xl font-bold font-mono tracking-tight tabular-nums leading-tight">
        {room.room}
      </span>
      <span className="text-xs font-semibold font-mono tabular-nums opacity-95 leading-tight">
        {total}/{cap}
      </span>
    </button>
  );
}
