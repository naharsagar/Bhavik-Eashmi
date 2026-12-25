import { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { COPY } from '../i18n';
import {
  LIMITS,
  ROOM_CATEGORIES,
  type Language,
  type RoomCategory,
  type RoomRecord,
  type VenueRecord,
} from '../types';

interface RoomSettingsModalProps {
  room: RoomRecord | null;
  venues: VenueRecord[];
  lang: Language;
  onClose: () => void;
  onSave: (
    data: { room: string; category: RoomCategory; capacity: number; note: string; venueId: string },
    existingId?: string
  ) => Promise<void> | void;
  onDelete?: (roomId: string) => Promise<void> | void;
}

const CAPACITY_PRESETS = [1, 2, 3, 4, 5, 6];

export function RoomSettingsModal({
  room,
  venues,
  lang,
  onClose,
  onSave,
  onDelete,
}: RoomSettingsModalProps) {
  const t = COPY[lang];
  const [roomNo, setRoomNo] = useState(room?.room || '');
  const [category, setCategory] = useState<RoomCategory>(room?.category || 'Normal');
  // Keep capacity as string so users can freely clear and type 1, 2, 3, 4, etc.
  const [capacityInput, setCapacityInput] = useState(String(room?.capacity ?? 4));
  const [note, setNote] = useState(room?.note || '');
  const [venueId, setVenueId] = useState(room?.venueId || '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = roomNo.trim();
    if (!trimmed) {
      setError(lang === 'hi' ? 'कृपया रूम नंबर लिखें।' : 'Please enter a room number.');
      return;
    }
    const parsedCap = parseInt(capacityInput, 10);
    if (!Number.isFinite(parsedCap) || parsedCap < 1 || parsedCap > LIMITS.roomMaxCapacity) {
      setError(
        lang === 'hi'
          ? `क्षमता 1 से ${LIMITS.roomMaxCapacity} के बीच लिखें।`
          : `Enter a capacity between 1 and ${LIMITS.roomMaxCapacity}.`
      );
      return;
    }
    setError('');
    setSaving(true);
    try {
      await onSave(
        {
          room: trimmed.slice(0, LIMITS.roomNo),
          category,
          capacity: parsedCap,
          note: note.trim().slice(0, LIMITS.roomNote),
          venueId,
        },
        room?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!room || !onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await onDelete(room.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-settings-title"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 id="room-settings-title" className="text-base font-semibold text-slate-900">
            {room ? `${t.editRoomTitle} — ${room.room}` : t.newRoomTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="rm-no" className="block text-xs font-medium text-slate-700">
                {t.roomNoLabel}
              </label>
              <input
                id="rm-no"
                type="text"
                value={roomNo}
                maxLength={LIMITS.roomNo}
                onChange={(e) => setRoomNo(e.target.value)}
                placeholder={t.roomNoPlaceholder}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 bg-white text-slate-900"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rm-cat" className="block text-xs font-medium text-slate-700">
                {t.categoryLabel}
              </label>
              <select
                id="rm-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as RoomCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white text-slate-900"
              >
                {ROOM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="rm-cap" className="block text-xs font-medium text-slate-700">
              {t.capacityLabel}
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {CAPACITY_PRESETS.map((num) => {
                const selected = capacityInput === String(num);
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setCapacityInput(String(num))}
                    className={`w-10 h-10 rounded-lg text-sm font-mono font-semibold border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#231117] text-white border-[#231117]'
                        : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {num}
                  </button>
                );
              })}
              <input
                id="rm-cap"
                type="text"
                inputMode="numeric"
                value={capacityInput}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                  setCapacityInput(digits);
                }}
                placeholder="1-50"
                aria-label={t.capacityLabel}
                className="w-20 h-10 px-3 text-sm font-mono tabular-nums rounded-lg border border-slate-200 bg-white text-slate-900 text-center"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rm-note" className="block text-xs font-medium text-slate-700">
              {t.noteLabel}
            </label>
            <input
              id="rm-note"
              type="text"
              value={note}
              maxLength={LIMITS.roomNote}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.notePlaceholder}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white text-slate-900"
            />
          </div>

          {venues.length > 0 && (
            <div className="space-y-1.5">
              <label htmlFor="rm-venue" className="block text-xs font-medium text-slate-700">
                {t.venueLabel}
              </label>
              <select
                id="rm-venue"
                value={venueId}
                onChange={(e) => setVenueId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white text-slate-900"
              >
                <option value="">{t.noVenueLinked}</option>
                {venues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          {room && onDelete ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleDelete()}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                confirmDelete
                  ? 'bg-red-700 text-white border-red-700 hover:bg-red-800'
                  : 'text-red-700 bg-red-50 border-red-200 hover:bg-red-100'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{confirmDelete ? t.confirmDeleteRoom : t.deleteRoom}</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#231117] text-white hover:bg-[#3a1d26] cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {t.saveRoom}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
