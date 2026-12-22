import { useEffect, useRef, useState } from 'react';
import type { ActiveTableUser } from '../types';

interface ActiveUsersPresenceProps {
  users?: ActiveTableUser[];
  currentUserId?: string;
  isDarkMode: boolean;
  maxVisible?: number;
}

const AVATAR_PALETTE = [
  'bg-indigo-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-rose-500',
  'bg-sky-500',
  'bg-violet-500',
  'bg-teal-500',
  'bg-orange-500',
];

function colorForUser(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

function getInitials(name: string): string {
  const parts = String(name || 'U')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatRole(role?: string): string {
  if (!role) return '';
  return role.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function ActiveUsersPresence({
  users = [],
  currentUserId,
  isDarkMode,
  maxVisible = 4,
}: ActiveUsersPresenceProps) {
  const [open, setOpen] = useState(false);
  const [tooltip, setTooltip] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const tipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTip = () => {
    if (tipTimerRef.current) {
      clearTimeout(tipTimerRef.current);
      tipTimerRef.current = null;
    }
    setTooltip(null);
  };

  const scheduleTip = (text: string) => {
    if (open) return;
    if (tipTimerRef.current) clearTimeout(tipTimerRef.current);
    tipTimerRef.current = setTimeout(() => {
      setTooltip(text);
    }, 450);
  };

  useEffect(() => () => {
    if (tipTimerRef.current) clearTimeout(tipTimerRef.current);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Exclude the current user (like Google Sheets: only show other people viewing this same table).
  const others = currentUserId
    ? users.filter((u) => String(u.id) !== String(currentUserId))
    : users;

  if (!others || others.length === 0) return null;

  const sorted = [...others].sort((a, b) => a.name.localeCompare(b.name));

  const visible = sorted.slice(0, maxVisible);
  const overflow = sorted.length - visible.length;
  const ringCls = isDarkMode ? 'ring-gray-900' : 'ring-white';

  return (
    <div className="relative flex items-center" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          clearTip();
          setOpen((prev) => !prev);
        }}
        onMouseLeave={clearTip}
        className={`group flex items-center gap-1.5 rounded-full px-1.5 py-1 transition-colors ${
          isDarkMode
            ? 'hover:bg-gray-800/90 text-gray-300'
            : 'hover:bg-gray-100 text-gray-700'
        }`}
        aria-label={`${sorted.length} active ${sorted.length === 1 ? 'user' : 'users'} on this table`}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <div className="flex items-center -space-x-2">
          {visible.map((u) => {
            const isMe = Boolean(currentUserId && u.id === currentUserId);
            const tipLabel = isMe ? `${u.name} (You)` : u.name;
            return (
              <span
                key={u.id}
                onMouseEnter={() => scheduleTip(tipLabel)}
                className={`relative inline-flex items-center justify-center w-7 h-7 rounded-full text-[11px] font-bold text-white ring-2 ${ringCls} ${colorForUser(u.id)} overflow-hidden flex-shrink-0 transition-transform group-hover:scale-[1.03]`}
              >
                {u.avatarUrl ? (
                  <img
                    src={u.avatarUrl}
                    alt={u.name}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <span>{getInitials(u.name)}</span>
                )}
              </span>
            );
          })}
          {overflow > 0 && (
            <span
              onMouseEnter={() => scheduleTip(`+${overflow} more viewing this table`)}
              className={`relative inline-flex items-center justify-center w-7 h-7 rounded-full text-[11px] font-bold ring-2 ${ringCls} flex-shrink-0 ${
                isDarkMode
                  ? 'bg-gray-800 text-gray-200'
                  : 'bg-gray-200 text-gray-700'
              }`}
            >
              +{overflow}
            </span>
          )}
        </div>
      </button>

      {!open && tooltip && (
        <div
          role="tooltip"
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium whitespace-nowrap shadow-md z-50 ${
            isDarkMode
              ? 'bg-gray-800 text-gray-100 border border-gray-700'
              : 'bg-gray-800 text-white'
          }`}
        >
          {tooltip}
        </div>
      )}

      {open && (
        <div
          role="dialog"
          aria-label="Active viewers"
          className={`absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl shadow-lg border z-50 py-2 origin-top-right ${
            isDarkMode
              ? 'bg-gray-900 border-gray-700 text-gray-200'
              : 'bg-white border-gray-200 text-gray-800'
          }`}
          style={{ animation: 'slideDownFade 0.16s ease-out forwards' }}
        >
          <div
            className={`px-3 pb-2 mb-1 border-b flex items-center justify-between ${
              isDarkMode ? 'border-gray-800' : 'border-gray-100'
            }`}
          >
            <span
              className={`text-[11px] font-bold uppercase tracking-wider ${
                isDarkMode ? 'text-gray-400' : 'text-gray-500'
              }`}
            >
              Viewing now
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded-full ${
                isDarkMode
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              {sorted.length}
            </span>
          </div>

          <div className="max-h-60 overflow-y-auto px-1.5 space-y-0.5">
            {sorted.map((u) => {
              const isMe = Boolean(currentUserId && u.id === currentUserId);
              const roleLabel = formatRole(u.role);
              return (
                <div
                  key={u.id}
                  className={`flex items-center gap-2.5 px-2 py-1.5 rounded-lg ${
                    isDarkMode ? 'hover:bg-gray-800/70' : 'hover:bg-gray-50'
                  }`}
                >
                  <span
                    className={`relative inline-flex items-center justify-center w-7 h-7 rounded-full text-[11px] font-bold text-white ${colorForUser(u.id)} overflow-hidden flex-shrink-0`}
                  >
                    {u.avatarUrl ? (
                      <img
                        src={u.avatarUrl}
                        alt={u.name}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <span>{getInitials(u.name)}</span>
                    )}
                    <span
                      className={`absolute bottom-0 right-0 w-2 h-2 rounded-full bg-emerald-400 ring-1 ${ringCls}`}
                      aria-hidden="true"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12.5px] font-medium truncate">
                        {u.name}
                      </span>
                      {isMe && (
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.2 rounded ${
                            isDarkMode
                              ? 'bg-gray-800 text-gray-400'
                              : 'bg-gray-100 text-gray-500'
                          }`}
                        >
                          You
                        </span>
                      )}
                    </div>
                    {roleLabel && (
                      <div
                        className={`text-[11px] truncate ${
                          isDarkMode ? 'text-gray-500' : 'text-gray-400'
                        }`}
                      >
                        {roleLabel}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
