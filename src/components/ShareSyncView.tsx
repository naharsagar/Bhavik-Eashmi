import { useState } from 'react';
import { Cloud, Copy, Download, LogIn, LogOut, Trash2, Upload, UserPlus } from 'lucide-react';
import type { User } from 'firebase/auth';
import { COPY } from '../i18n';
import { buildRoomsCsv, decodeShareCode, encodeShareCode, isValidIdString } from '../lib/roomUtils';
import {
  LIMITS,
  type EventMember,
  type Language,
  type MemberRole,
  type RoomRecord,
  type VenueRecord,
} from '../types';

interface ShareSyncViewProps {
  rooms: RoomRecord[];
  venues: VenueRecord[];
  lang: Language;
  user: User | null;
  isCloudActive: boolean;
  canManageMembers: boolean;
  readOnly: boolean;
  hasLocalRoomsToUpload: boolean;
  members: EventMember[];
  onSignIn: () => void;
  onSignOut: () => void;
  onUploadLocalToCloud: () => Promise<void>;
  onImportRooms: (rooms: RoomRecord[]) => Promise<void>;
  onAddMember: (uid: string, label: string, role: MemberRole) => Promise<void>;
  onRemoveMember: (uid: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export function ShareSyncView({
  rooms,
  venues,
  lang,
  user,
  isCloudActive,
  canManageMembers,
  readOnly,
  hasLocalRoomsToUpload,
  members,
  onSignIn,
  onSignOut,
  onUploadLocalToCloud,
  onImportRooms,
  onAddMember,
  onRemoveMember,
  onNotify,
}: ShareSyncViewProps) {
  const t = COPY[lang];
  const [syncText, setSyncText] = useState('');
  const [coordUid, setCoordUid] = useState('');
  const [coordLabel, setCoordLabel] = useState('');
  const [coordRole, setCoordRole] = useState<MemberRole>('coordinator');
  const [busy, setBusy] = useState(false);

  const handleGenerateCopy = () => {
    const code = encodeShareCode(rooms);
    setSyncText(code);
    navigator.clipboard?.writeText(code).catch(() => {});
    onNotify(t.toastCodeReady);
  };

  const handleImport = async () => {
    if (readOnly) {
      onNotify(t.toastReadOnly, 'error');
      return;
    }
    try {
      const parsed = decodeShareCode(syncText);
      setBusy(true);
      await onImportRooms(parsed);
      onNotify(t.toastCodeLoaded);
    } catch {
      onNotify(t.toastCodeInvalid, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCsv = () => {
    const venueMap: Record<string, string> = {};
    venues.forEach((v) => {
      venueMap[v.id] = v.name;
    });
    const csv = buildRoomsCsv(rooms, venueMap);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bhavik-rashmi-rooms.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleAddCoordinator = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUid = coordUid.trim();
    if (!isValidIdString(trimmedUid)) {
      onNotify(
        lang === 'hi' ? 'सही यूज़र ID डालें (सिर्फ़ अक्षर, अंक, - या _)।' : 'Enter a valid User ID.',
        'error'
      );
      return;
    }
    setBusy(true);
    try {
      await onAddMember(trimmedUid, coordLabel.trim().slice(0, LIMITS.memberLabel), coordRole);
      setCoordUid('');
      setCoordLabel('');
      onNotify(lang === 'hi' ? 'कोऑर्डिनेटर जोड़ दिया गया।' : 'Coordinator added.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t.syncTitle}</h2>
        <p className="text-sm text-slate-600 mt-1">
          {isCloudActive ? t.cloudMode : t.localMode}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Cloud Sync / Family Coordinators */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Cloud className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span>{t.coordinatorsHeading}</span>
              </h3>
              <p className="text-xs text-slate-500 mt-1">{t.signInToSyncDesc}</p>
            </div>
          </div>

          {!user ? (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              <span>{t.signIn}</span>
            </button>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {user.displayName || user.email}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{user.email}</p>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.signOut}</span>
                </button>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-600">{t.yourUidLabel}</span>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-800 truncate">
                    {user.uid}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(user.uid).catch(() => {});
                      onNotify(t.toastCopied);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.copyUid}</span>
                  </button>
                </div>
              </div>

              {hasLocalRoomsToUpload && !readOnly && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void onUploadLocalToCloud().finally(() => setBusy(false));
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.uploadLocalBtn}</span>
                </button>
              )}

              {canManageMembers && (
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <form onSubmit={(e) => void handleAddCoordinator(e)} className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={coordUid}
                        onChange={(e) => setCoordUid(e.target.value)}
                        placeholder={t.addCoordUidPlaceholder}
                        className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 bg-white text-slate-900"
                      />
                      <input
                        type="text"
                        value={coordLabel}
                        maxLength={LIMITS.memberLabel}
                        onChange={(e) => setCoordLabel(e.target.value)}
                        placeholder={t.addCoordLabelPlaceholder}
                        className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-900"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={coordRole}
                        onChange={(e) => setCoordRole(e.target.value as MemberRole)}
                        className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-900"
                      >
                        <option value="coordinator">{t.roleCoordinator}</option>
                        <option value="viewer">{t.roleViewer}</option>
                      </select>
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.addCoordBtn}</span>
                      </button>
                    </div>
                  </form>

                  {members.length > 0 && (
                    <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                      {members.map((m) => (
                        <li key={m.uid} className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs bg-slate-50/50">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {m.label || m.uid}
                            </div>
                            <div className="text-slate-500 font-mono truncate">
                              {m.uid} · {m.role === 'coordinator' ? t.roleCoordinator : t.roleViewer}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void onRemoveMember(m.uid)}
                            aria-label={t.remove}
                            className="p-1.5 rounded-md text-red-700 hover:bg-red-50 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Share / Backup Code (kept verbatim from original HTML workflow) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">{t.syncCodeHeading}</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">{t.syncCodeDesc}</p>
          </div>

          <textarea
            value={syncText}
            onChange={(e) => setSyncText(e.target.value)}
            rows={5}
            placeholder={t.syncCodePlaceholder}
            className="w-full px-3 py-2.5 text-xs font-mono rounded-lg border border-slate-200 bg-slate-50 text-slate-900"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGenerateCopy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.generateCopyCode}</span>
            </button>
            <button
              type="button"
              disabled={busy || !syncText.trim() || readOnly}
              onClick={() => void handleImport()}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {t.loadCode}
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.downloadCsv}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
