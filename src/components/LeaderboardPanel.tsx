'use client';

import { Check, Edit2, LogIn, RefreshCw, Trophy } from 'lucide-react';
import { motion } from 'motion/react';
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
      <div className="flex items-center justify-between gap-3 bg-[#090D16]/75 border border-white/10 rounded-lg px-3.5 py-2.5">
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
                    className="h-9 w-36 px-2.5 rounded-md bg-[#131A26] border border-amber-400/70 text-xs font-mono font-bold text-white focus-visible:outline-2 focus-visible:outline-amber-400"
                  />
                  <button
                    type="button"
                    disabled={savingCallsign}
                    onClick={() => void handleSave()}
                    className="h-9 px-3 rounded-md bg-amber-400 hover:bg-amber-300 text-[#0B0F19] text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-sm font-bold text-[#F6B868] truncate">
                    {callsign}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftCallsign(callsign);
                      setEditing(true);
                    }}
                    aria-label="Edit Pilot Callsign"
                    title="Edit Pilot Callsign"
                    className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/[0.08] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
                  >
                    <Edit2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
              <span className="text-[11px] text-slate-300 truncate">
                {profile?.rankTitle ?? 'Flight Cadet'}
                {myIndex >= 0 ? ` · Global #${myIndex + 1}` : ' · Complete a sortie to rank'}
              </span>
            </div>

            <motion.button
              type="button"
              onClick={onRefresh}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.92 }}
              aria-label="Refresh global rankings"
              title="Refresh global rankings"
              className="h-9 w-9 shrink-0 flex items-center justify-center rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </motion.button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 w-full">
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-slate-100">Post to Global Rankings</span>
              <span className="text-[11px] text-slate-400">
                Sign in with Google to earn pilot ranks & compare globally
              </span>
            </div>
            <motion.button
              type="button"
              disabled={signingIn}
              onClick={onSignIn}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              className="h-9 px-3.5 shrink-0 inline-flex items-center gap-1.5 rounded-md bg-gradient-to-r from-[#F6B868] to-[#E88A72] hover:brightness-110 text-[#0B0F19] text-xs font-bold transition-all cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{signingIn ? 'Signing in...' : 'Sign In'}</span>
            </motion.button>
          </div>
        )}
      </div>

      {/* Rankings Table */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs text-slate-300 px-1">
          <span>
            Top Pilots · {mode === 'sortie' ? '8-Sector Bombing Sortie' : 'Endless Escalation'}
          </span>
          <span className="font-mono tabular-nums text-slate-400">{entries.length} Ranked</span>
        </div>

        {error ? (
          <div className="rounded-lg border border-red-900/60 bg-red-950/35 p-3 text-xs text-red-300">
            {error}
          </div>
        ) : loading && entries.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 font-mono">
            Loading global flight records...
          </div>
        ) : entries.length === 0 ? (
          <div className="py-8 px-4 text-center rounded-lg border border-white/10 bg-[#090D16]/65 flex flex-col items-center gap-2">
            <Trophy className="w-5 h-5 text-[#F6B868]" aria-hidden="true" />
            <p className="text-xs text-slate-200 font-medium">
              No sorties logged in this division yet.
            </p>
            <p className="text-[11px] text-slate-400">
              Fly a bombing run and claim the #1 global spot.
            </p>
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-lg border border-white/10 bg-[#090D16]/80">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#101624] border-b border-white/10 text-[11px] text-slate-400">
                <tr>
                  <th className="py-2 pl-3 pr-2 font-medium w-10">#</th>
                  <th className="py-2 px-2 font-medium">Pilot</th>
                  <th className="py-2 px-2 font-medium text-center w-10">Grd</th>
                  <th className="py-2 px-2 font-medium text-right">Bnk</th>
                  <th className="py-2 pl-2 pr-3 font-medium text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {entries.map((entry, idx) => {
                  const isMe = currentUid !== null && entry.uid === currentUid;
                  return (
                    <tr
                      key={entry.uid}
                      className={
                        isMe
                          ? 'bg-amber-500/14 text-white'
                          : 'text-slate-200 hover:bg-white/[0.04] transition-colors'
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
                      <td className="py-2 pl-2 pr-3 font-mono tabular-nums text-right font-bold text-[#F6B868]">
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
