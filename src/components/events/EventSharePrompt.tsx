"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Loader2, Share2, X } from "lucide-react";
import { shareEventWithConnectionsAction } from "@/app/actions/social";
import { useEventAttendance } from "./EventAttendanceProvider";
import type { FriendAttendingSummary } from "@/types/social";

interface EventSharePromptProps {
  eventId: string;
  eventTitle: string;
  coverImage: string | null;
  connections: FriendAttendingSummary[];
}

export default function EventSharePrompt({
  eventId,
  eventTitle,
  coverImage,
  connections,
}: EventSharePromptProps) {
  const attendance = useEventAttendance();
  const uniqueConnections = useMemo(() => {
    const seen = new Set<string>();
    return connections.filter((connection) => {
      if (!connection.user_id || seen.has(connection.user_id)) return false;
      seen.add(connection.user_id);
      return true;
    });
  }, [connections]);

  if (!attendance?.isSharePromptOpen || uniqueConnections.length === 0) {
    return null;
  }

  return (
    <EventSharePromptDialog
      eventId={eventId}
      eventTitle={eventTitle}
      coverImage={coverImage}
      connections={uniqueConnections}
      onClose={attendance.closeSharePrompt}
    />
  );
}

function EventSharePromptDialog({
  eventId,
  eventTitle,
  coverImage,
  connections,
  onClose,
}: EventSharePromptProps & { onClose: () => void }) {
  const connectionIds = useMemo(
    () => connections.map((connection) => connection.user_id),
    [connections]
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(connectionIds);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successCount, setSuccessCount] = useState<number | null>(null);

  const toggleSelected = (userId: string) => {
    setSelectedIds((current) =>
      current.includes(userId)
        ? current.filter((id) => id !== userId)
        : [...current, userId]
    );
  };

  const handleShare = async () => {
    if (selectedIds.length === 0 || isSending) return;
    setIsSending(true);
    setError(null);
    try {
      const result = await shareEventWithConnectionsAction({
        eventId,
        recipientUserIds: selectedIds,
      });

      if (!result.ok) {
        setError(result.error || "Unable to share this event.");
        return;
      }

      setSuccessCount(result.sharedCount);
    } catch {
      setError("Unable to share this event right now.");
    } finally {
      setIsSending(false);
    }
  };

  const close = useCallback(() => {
    if (!isSending) onClose();
  }, [isSending, onClose]);

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [close]);

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-share-title"
        className="w-full max-w-md rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-700">Share the experience</p>
            <h2 id="event-share-title" className="mt-1 text-xl font-bold text-slate-900">
              Invite your connections
            </h2>
            <p className="mt-1 text-sm leading-5 text-slate-500">
              You’re going. Who else should be part of it?
            </p>
          </div>
          <button type="button" onClick={close} disabled={isSending} aria-label="Close" className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 disabled:opacity-50">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-3">
          {coverImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverImage} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
              <Share2 className="h-6 w-6" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500">Event to share</p>
            <p className="mt-1 line-clamp-2 text-sm font-semibold text-slate-900">{eventTitle}</p>
          </div>
        </div>

        {successCount !== null ? (
          <div className="py-8 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <Check className="h-6 w-6" />
            </span>
            <h3 className="mt-3 font-semibold text-slate-900">Event shared</h3>
            <p className="mt-1 text-sm text-slate-500">Shared with {successCount} {successCount === 1 ? "connection" : "connections"}.</p>
            <button type="button" onClick={close} className="mt-5 w-full rounded-full bg-violet-600 px-5 py-3 text-sm font-semibold text-white hover:bg-violet-700">Done</button>
          </div>
        ) : (
          <>
            <div className="mt-5 flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-800">Your connections</p>
              <button type="button" onClick={() => setSelectedIds(selectedIds.length === connections.length ? [] : connectionIds)} className="text-xs font-semibold text-violet-700">
                {selectedIds.length === connections.length ? "Deselect all" : "Select all"}
              </button>
            </div>

            <div className="mt-3 grid max-h-52 grid-cols-3 gap-2.5 overflow-y-auto sm:grid-cols-4 sm:gap-3">
              {connections.map((connection) => {
                const selected = selectedIds.includes(connection.user_id);
                const name = connection.display_name || connection.username || "Connection";
                return (
                  <button
                    key={connection.user_id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleSelected(connection.user_id)}
                    className={`flex min-w-0 flex-col items-center gap-1.5 rounded-xl p-2 transition ${selected ? "bg-violet-50 ring-1 ring-violet-200" : "hover:bg-slate-50"}`}
                  >
                    <span className="relative">
                      {connection.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={connection.avatar_url} alt="" className="h-12 w-12 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-violet-100 text-sm font-semibold text-violet-700">{name.charAt(0).toUpperCase()}</span>
                      )}
                      {selected && <span className="absolute -right-0.5 -top-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-violet-600 text-white"><Check className="h-3 w-3" /></span>}
                    </span>
                    <span className="w-full truncate text-center text-[11px] font-medium text-slate-700">{name}</span>
                  </button>
                );
              })}
            </div>

            {error && <p role="alert" className="mt-3 text-xs text-red-600">{error}</p>}
            <button
              type="button"
              onClick={handleShare}
              disabled={selectedIds.length === 0 || isSending}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-violet-600 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
              {selectedIds.length > 0
                ? `Share with ${selectedIds.length} ${selectedIds.length === 1 ? "connection" : "connections"}`
                : "Select connections"}
            </button>
            <button type="button" onClick={close} disabled={isSending} className="mt-2 w-full rounded-full px-5 py-2.5 text-sm font-medium text-slate-500 hover:bg-slate-50 disabled:opacity-50">Maybe later</button>
          </>
        )}
      </section>
    </div>
  );
}
