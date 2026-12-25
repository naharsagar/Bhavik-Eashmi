import { useState } from 'react';
import { MessageCircle, Phone, Plus, Settings2, Star, Trash2, X } from 'lucide-react';
import { COPY } from '../i18n';
import { buildWhatsAppUrl, cleanPhone, sanitizeGuests } from '../lib/roomUtils';
import {
  LIMITS,
  type GuestEntry,
  type Language,
  type RoomRecord,
  type RoomStateMode,
  type VenueRecord,
} from '../types';

interface RoomModalProps {
  room: RoomRecord;
  venues: VenueRecord[];
  lang: Language;
  readOnly: boolean;
  onClose: () => void;
  onSave: (
    roomId: string,
    stateMode: RoomStateMode,
    guests: GuestEntry[],
    capacity?: number
  ) => Promise<void> | void;
  onOpenSettings: () => void;
}

interface EditableGuestRow {
  name: string;
  countText: string;
  phone: string;
  primary: boolean;
}

const CAPACITY_PRESETS = [1, 2, 3, 4, 5, 6];

export function RoomModal({
  room,
  venues,
  lang,
  readOnly,
  onClose,
  onSave,
  onOpenSettings,
}: RoomModalProps) {
  const t = COPY[lang];
  const [stateMode, setStateMode] = useState<RoomStateMode>(room.stateMode || 'auto');
  const [capacityText, setCapacityText] = useState(String(room.capacity || 4));
  const [guests, setGuests] = useState<EditableGuestRow[]>(
    room.guests && room.guests.length > 0
      ? room.guests.map((g) => ({
          name: g.name,
          countText: String(g.count ?? 1),
          phone: g.phone,
          primary: g.primary,
        }))
      : [{ name: '', countText: '1', phone: '', primary: true }]
  );
  const [saving, setSaving] = useState(false);

  const venueName = room.venueId ? venues.find((v) => v.id === room.venueId)?.name : undefined;

  const updateGuest = (index: number, patch: Partial<EditableGuestRow>) => {
    setGuests((prev) =>
      prev.map((g, i) => {
        if (patch.primary) {
          return { ...g, primary: i === index };
        }
        return i === index ? { ...g, ...patch } : g;
      })
    );
  };

  const addGuestRow = () => {
    if (guests.length >= LIMITS.guestCountPerRoom) return;
    setGuests((prev) => [
      ...prev,
      { name: '', countText: '1', phone: '', primary: prev.length === 0 },
    ]);
  };

  const removeGuestRow = (index: number) => {
    setGuests((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (next.length > 0 && !next.some((g) => g.primary)) {
        next[0] = { ...next[0], primary: true };
      }
      return next;
    });
  };

  const resolvedCapacity = (() => {
    const num = parseInt(capacityText, 10);
    if (!Number.isFinite(num) || num < 1) return room.capacity || 4;
    return Math.min(LIMITS.roomMaxCapacity, num);
  })();

  const toSanitizedGuests = (): GuestEntry[] =>
    sanitizeGuests(
      guests.map((g) => ({
        name: g.name,
        count: Math.max(0, parseInt(g.countText, 10) || 0),
        phone: g.phone,
        primary: g.primary,
      }))
    );

  const handleSave = async () => {
    if (readOnly) return;
    setSaving(true);
    try {
      await onSave(room.id, stateMode, toSanitizedGuests(), resolvedCapacity);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (readOnly) return;
    setSaving(true);
    try {
      await onSave(room.id, 'free', [], resolvedCapacity);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const totalCount = guests.reduce((s, g) => s + (parseInt(g.countText, 10) || 0), 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-slate-200 rounded-xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200">
          <div>
            <h2 id="room-modal-title" className="text-lg font-semibold text-slate-900 tabular-nums">
              {room.room} · {room.category}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {t.capacityLabel}: {resolvedCapacity}
              {room.note ? ` · ${room.note}` : ''}
              {venueName ? ` · ${venueName}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!readOnly && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.roomSettings}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t.cancel}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Quick editable room capacity directly in room modal */}
          <div className="space-y-2">
            <label htmlFor="modal-room-cap" className="block text-sm font-medium text-slate-800">
              {t.capacityLabel}
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {CAPACITY_PRESETS.map((num) => {
                const selected = capacityText === String(num);
                return (
                  <button
                    key={num}
                    type="button"
                    disabled={readOnly}
                    onClick={() => setCapacityText(String(num))}
                    className={`w-10 h-10 rounded-lg text-sm font-mono font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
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
                id="modal-room-cap"
                type="text"
                inputMode="numeric"
                disabled={readOnly}
                value={capacityText}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                  setCapacityText(digits);
                }}
                placeholder="1-50"
                className="w-20 h-10 px-3 text-sm font-mono tabular-nums rounded-lg border border-slate-200 bg-white text-slate-900 text-center disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="room-state-select" className="block text-sm font-medium text-slate-800">
              {t.statusModeLabel}
            </label>
            <select
              id="room-state-select"
              value={stateMode}
              disabled={readOnly}
              onChange={(e) => setStateMode(e.target.value as RoomStateMode)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-900 disabled:bg-slate-50"
            >
              <option value="auto">{t.stateAuto}</option>
              <option value="free">{t.stateFree}</option>
              <option value="partial">{t.statePartial}</option>
              <option value="full">{t.stateFull}</option>
            </select>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900 tabular-nums">
                {t.guestListHeading} ({totalCount} / {resolvedCapacity})
              </h3>
              {!readOnly && guests.length < LIMITS.guestCountPerRoom && (
                <button
                  type="button"
                  onClick={addGuestRow}
                  className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.addGuest.replace(/^\+\s*/, '')}</span>
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {guests.length === 0 ? (
                <div className="p-4 text-sm text-slate-500 text-center bg-slate-50">
                  {t.emptyRoom}
                </div>
              ) : (
                guests.map((g, idx) => {
                  const phone = cleanPhone(g.phone);
                  const waHref = buildWhatsAppUrl(
                    phone,
                    g.name,
                    room.room,
                    room.category,
                    lang,
                    venueName
                  );
                  return (
                    <div key={idx} className="p-3.5 bg-white space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="radio"
                            name="primaryGuest"
                            checked={g.primary}
                            disabled={readOnly}
                            onChange={() => updateGuest(idx, { primary: true })}
                            className="accent-slate-900"
                          />
                          <Star
                            className={`w-3.5 h-3.5 ${g.primary ? 'fill-amber-500 text-amber-500' : 'text-slate-300'}`}
                            aria-hidden="true"
                          />
                          <span>{t.primaryContact}</span>
                        </label>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => removeGuestRow(idx)}
                            className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.remove}</span>
                          </button>
                        )}
                      </div>

                      <input
                        type="text"
                        value={g.name}
                        maxLength={LIMITS.guestName}
                        disabled={readOnly}
                        onChange={(e) => updateGuest(idx, { name: e.target.value })}
                        placeholder={t.guestNamePlaceholder}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white text-slate-900 disabled:bg-slate-50"
                      />

                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={g.countText}
                          disabled={readOnly}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                            updateGuest(idx, { countText: digits });
                          }}
                          placeholder={t.countPlaceholder}
                          className="col-span-1 px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 bg-white text-slate-900 text-center disabled:bg-slate-50"
                        />
                        <input
                          type="tel"
                          value={g.phone}
                          maxLength={LIMITS.guestPhone}
                          disabled={readOnly}
                          onChange={(e) => updateGuest(idx, { phone: e.target.value })}
                          placeholder={t.phonePlaceholder}
                          className="col-span-2 px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 bg-white text-slate-900 disabled:bg-slate-50"
                        />
                      </div>

                      {phone && (
                        <div className="flex items-center gap-2 pt-0.5">
                          <a
                            href={`tel:${phone}`}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 text-slate-800 hover:bg-slate-50"
                          >
                            <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.call}</span>
                          </a>
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#166534] text-white hover:bg-[#14532d]"
                          >
                            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.wa}</span>
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          {!readOnly ? (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleClear()}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-[#007a3d] text-[#006633] bg-emerald-50 hover:bg-emerald-100 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {t.clearRoom}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#231117] text-white hover:bg-[#3a1d26] cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {t.save}
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="ml-auto px-4 py-2 text-xs font-semibold rounded-lg bg-[#231117] text-white hover:bg-[#3a1d26] cursor-pointer"
            >
              {t.cancel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
