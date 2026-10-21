import React, { useState } from "react";
import {
  ExternalLink,
  Video,
  FileText,
  Clock,
  Calendar,
  User,
  Edit3,
  Save,
  X,
} from "lucide-react";
import { Button, StatusBadge, Toast } from "@/components/ui";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { normalizeApiError } from "@/shared/api/apiError";
import type { Session } from "@/features/sessions/types";
import type { FeedbackMessage } from "@/shared/types/api";

interface SessionOverviewTabProps {
  session: Session;
  isSessionMentor: boolean;
  onSessionUpdated: () => void;
}

export const SessionOverviewTab: React.FC<SessionOverviewTabProps> = ({
  session,
  isSessionMentor,
  onSessionUpdated,
}) => {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  const [title, setTitle] = useState(session.title || "");
  const [meetingLink, setMeetingLink] = useState(session.meetingLink || "");
  const [recordingLink, setRecordingLink] = useState(
    session.recordingLink || "",
  );
  const [notes, setNotes] = useState(session.notes || "");

  const handleStartEdit = () => {
    setTitle(session.title || "");
    setMeetingLink(session.meetingLink || "");
    setRecordingLink(session.recordingLink || "");
    setNotes(session.notes || "");
    setEditing(true);
    setFeedback(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await sessionsApi.updateTeachingDetails(session.id, {
        title: title.trim() || null,
        meetingLink: meetingLink.trim() || null,
        recordingLink: recordingLink.trim() || null,
        notes: notes.trim() || null,
        expectedUpdatedAt: session.updatedAt,
      });
      setFeedback({
        tone: "success",
        text: "Teaching details updated successfully.",
      });
      setEditing(false);
      onSessionUpdated();
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const canJoin = session.meetingLink && session.status !== "Cancelled";

  return (
    <div className="space-y-6">
      {feedback && (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      )}

      {/* Main Overview Card */}
      <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <span className="text-xs font-semibold text-brand-700 tracking-wider uppercase">
              Topic / Session Title
            </span>
            <h3 className="text-lg font-bold text-slate-900 mt-0.5">
              {session.title || `Session · ${session.sessionDate}`}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={session.status} />
            {isSessionMentor && !editing && session.status !== "Cancelled" && (
              <Button
                variant="secondary"
                onClick={handleStartEdit}
                className="text-xs"
              >
                <Edit3 className="w-3.5 h-3.5 mr-1" />
                Edit details
              </Button>
            )}
          </div>
        </div>

        {/* Edit Form */}
        {editing ? (
          <form onSubmit={handleSave} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Session Topic / Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={255}
                placeholder="e.g. Unit 3: Technology and Innovations"
                className="w-full text-base md:text-sm placeholder:text-ink-muted px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Meeting Link (Google Meet / Zoom)
                </label>
                <input
                  type="url"
                  value={meetingLink}
                  onChange={(e) => setMeetingLink(e.target.value)}
                  placeholder="https://meet.google.com/..."
                  className="w-full text-base md:text-sm placeholder:text-ink-muted px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Recording Link
                </label>
                <input
                  type="url"
                  value={recordingLink}
                  onChange={(e) => setRecordingLink(e.target.value)}
                  placeholder="https://..."
                  className="w-full text-base md:text-sm placeholder:text-ink-muted px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Teaching Notes & Agenda
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={4}
                placeholder="Notes for students or teaching plan..."
                className="w-full text-base md:text-sm placeholder:text-ink-muted px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setEditing(false)}
                disabled={busy}
              >
                <X className="w-4 h-4 mr-1" />
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                <Save className="w-4 h-4 mr-1" />
                {busy ? "Saving..." : "Save changes"}
              </Button>
            </div>
          </form>
        ) : (
          /* View Details */
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                <Calendar className="w-5 h-5 text-brand-600 flex-shrink-0" />
                <div>
                  <div className="text-[11px] font-medium text-slate-500">
                    Date
                  </div>
                  <div className="text-sm font-semibold text-slate-800">
                    {session.sessionDate}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                <Clock className="w-5 h-5 text-brand-600 flex-shrink-0" />
                <div>
                  <div className="text-[11px] font-medium text-slate-500">
                    Time
                  </div>
                  <div className="text-sm font-semibold text-slate-800">
                    {session.startTime} – {session.endTime}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                <User className="w-5 h-5 text-brand-600 flex-shrink-0" />
                <div>
                  <div className="text-[11px] font-medium text-slate-500">
                    Mentor
                  </div>
                  <div className="text-sm font-semibold text-slate-800">
                    {session.mentorName}
                  </div>
                </div>
              </div>
            </div>

            {/* Links and Actions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-lg border border-slate-200 bg-white flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 mb-1">
                    <Video className="w-4 h-4 text-brand-600" />
                    Online Classroom
                  </div>
                  {session.meetingLink ? (
                    <a
                      href={session.meetingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block min-h-8 text-xs text-brand-700 hover:underline break-all"
                    >
                      {session.meetingLink}
                    </a>
                  ) : (
                    <p className="text-xs text-ink-muted italic">
                      No meeting link provided.
                    </p>
                  )}
                </div>
                {canJoin && (
                  <div className="mt-3">
                    <a
                      href={session.meetingLink!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent-600 hover:bg-accent-700 text-white text-xs font-semibold shadow-sm transition-colors"
                    >
                      <Video className="w-4 h-4" />
                      Join Classroom
                      <ExternalLink className="w-3.5 h-3.5 ml-1" />
                    </a>
                  </div>
                )}
              </div>

              <div className="p-4 rounded-lg border border-slate-200 bg-white">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 mb-1">
                  <FileText className="w-4 h-4 text-brand-600" />
                  Recording Link
                </div>
                {session.recordingLink ? (
                  <a
                    href={session.recordingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block min-h-8 text-xs text-brand-700 hover:underline break-all"
                  >
                    {session.recordingLink}
                  </a>
                ) : (
                  <p className="text-xs text-ink-muted italic">
                    No recording available yet.
                  </p>
                )}
              </div>
            </div>

            {/* Notes */}
            <div className="p-4 rounded-lg border border-slate-200 bg-white">
              <h4 className="text-xs font-semibold text-slate-700 mb-2">
                Teaching Notes & Agenda
              </h4>
              {session.notes ? (
                <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {session.notes}
                </p>
              ) : (
                <p className="text-xs text-ink-muted italic">
                  No notes added for this session.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
