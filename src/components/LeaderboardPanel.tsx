import { Check, Edit2, LogIn, RefreshCw, Trophy } from 'lucide-react';
import { useState } from 'react';
import { LeaderboardEntry, PilotProfileData, sanitizeCallsign } from '../game/ranking';
import { GameMode, PilotGrade } from '../game/types';

interface LeaderboardPanelProps {
  mode: GameMode;
  entries: LeaderboardEntry[];
  loading: boolean;
  error: string | null;
  currentUid: string | null;
  callsign: string;
  profile: PilotProfileData | null;
  signingIn: boolean;
  onRefresh: () => void;
  onSignIn: () => void;
  onSaveCallsign: (next: string) => Promise<void>;
}

function gradeColor(grade: PilotGrade): string {
  switch (grade) {
    case 'S+':
      return 'text-amber-300';
    case 'S':
      return 'text-emerald-400';
    case 'A':
      return 'text-sky-400';
    case 'B':
      return 'text-slate-200';
    default:
      return 'text-slate-400';
  }
}

export function LeaderboardPanel({
  mode,
  entries,
  loading,
  error,
  currentUid,
  callsign,
  profile,
  signingIn,
  onRefresh,
  onSignIn,
  onSaveCallsign,
}: LeaderboardPanelProps) {
  const [editing, setEditing] = useState(false);
  const [draftCallsign, setDraftCallsign] = useState(callsign);
  const [savingCallsign, setSavingCallsign] = useState(false);

  const myIndex = currentUid ? entries.findIndex((e) => e.uid === currentUid) : -1;

  const handleSave = async () => {
    const clean = sanitizeCallsign(draftCallsign, callsign);
    setSavingCallsign(true);
    try {
      await onSaveCallsign(clean);
      setEditing(false);
    } finally {
      setSavingCallsign(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Pilot Identity & Callsign Strip */}
      <div className="flex items-center justify-between gap-3 bg-[#10161C] border border-slate-800 rounded-lg px-3.5 py-2.5">
        {currentUid ? (
          <div className="flex items-center justify-between gap-2 w-full min-w-0">
            <div className="flex flex-col min-w-0">
              {editing ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={draftCallsign}
                    maxLength={20}
                    onChange={(e) => setDraftCallsign(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSave();
                      if (e.key === 'Escape') setEditing(false);
                    }}
                    aria-label="Pilot Callsign"
                    className="h-7 w-36 px-2 rounded bg-[#18212A] border border-amber-500/60 text-xs font-mono font-bold text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingCallsign}
                    onClick={() => void handleSave()}
                    className="h-7 px-2 rounded bg-amber-500 hover:bg-amber-400 text-[#14191F] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>Save</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-sm font-bold text-amber-400 truncate">
                    {callsign}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftCallsign(callsign);
                      setEditing(true);
                    }}
                    title="Edit Pilot Callsign"
                    className="text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <span className="text-[11px] text-slate-400 truncate">
                {profile?.rankTitle ?? 'Flight Cadet'}
                {myIndex >= 0 ? ` · Global #${myIndex + 1}` : ' · Complete a sortie to rank'}
              </span>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              title="Refresh global rankings"
              className="h-8 w-8 shrink-0 flex items-center justify-center rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 w-full">
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-slate-200">Post to Global Rankings</span>
              <span className="text-[11px] text-slate-400">
                Sign in with Google to earn pilot ranks & compare globally
              </span>
            </div>
            <button
              type="button"
              disabled={signingIn}
              onClick={onSignIn}
              className="h-8 px-3 shrink-0 inline-flex items-center gap-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-[#14191F] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{signingIn ? 'Signing in...' : 'Sign In'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Rankings Table */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs text-slate-400 px-1">
          <span>
            Top Pilots · {mode === 'sortie' ? '8-Sector Bombing Sortie' : 'Endless Escalation'}
          </span>
          <span className="font-mono tabular-nums">{entries.length} Ranked</span>
        </div>

        {error ? (
          <div className="rounded-lg border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-300">
            {error}
          </div>
        ) : loading && entries.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 font-mono">
            Loading global flight records...
          </div>
        ) : entries.length === 0 ? (
          <div className="py-8 px-4 text-center rounded-lg border border-slate-800/80 bg-[#10161C]/60 flex flex-col items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400/80" />
            <p className="text-xs text-slate-300 font-medium">
              No sorties logged in this division yet.
            </p>
            <p className="text-[11px] text-slate-400">
              Fly a bombing run and claim the #1 global spot.
            </p>
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-800 bg-[#10161C]/80">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#131A22] border-b border-slate-800 text-[11px] text-slate-400">
                <tr>
                  <th className="py-2 pl-3 pr-2 font-medium w-10">#</th>
                  <th className="py-2 px-2 font-medium">Pilot</th>
                  <th className="py-2 px-2 font-medium text-center w-10">Grd</th>
                  <th className="py-2 px-2 font-medium text-right">Bnk</th>
                  <th className="py-2 pl-2 pr-3 font-medium text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {entries.map((entry, idx) => {
                  const isMe = currentUid !== null && entry.uid === currentUid;
                  return (
                    <tr
                      key={entry.uid}
                      className={
                        isMe
                          ? 'bg-amber-500/12 text-white'
                          : 'text-slate-200 hover:bg-slate-800/40'
                      }
                    >
                      <td className="py-2 pl-3 pr-2 font-mono tabular-nums font-bold text-slate-400">
                        {idx === 0 ? (
                          <span className="text-amber-400">1</span>
                        ) : idx === 1 ? (
                          <span className="text-slate-200">2</span>
                        ) : idx === 2 ? (
                          <span className="text-amber-600">3</span>
                        ) : (
                          idx + 1
                        )}
                      </td>
                      <td className="py-2 px-2 font-mono font-semibold truncate max-w-[130px]">
                        <span>{entry.callsign}</span>
                        {isMe && (
                          <span className="ml-1.5 text-[10px] font-sans font-semibold text-amber-400">
                            YOU
                          </span>
                        )}
                      </td>
                      <td
                        className={`py-2 px-2 font-mono font-bold text-center ${gradeColor(
                          entry.grade
                        )}`}
                      >
                        {entry.grade}
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-right text-slate-400">
                        {entry.bunkersDestroyed}
                      </td>
                      <td className="py-2 pl-2 pr-3 font-mono tabular-nums text-right font-bold text-amber-300">
                        {entry.score.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
