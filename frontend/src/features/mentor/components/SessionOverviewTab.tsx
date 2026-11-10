import {
  MentorNotice,
  mentorMessage,
  mentorText,
} from "@/features/mentor/i18n";

import { useTranslation } from "@/shared/i18n";

import React, { useId, useRef, useState } from "react";
import {
  Video,
  FileText,
  Clock,
  Calendar,
  User,
  Edit3,
  Save,
  X,
} from "lucide-react";
import { Button, Toast } from "@/components/ui";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { normalizeApiError } from "@/shared/api/apiError";
import type { Session } from "@/features/sessions/types";
import type { MentorFeedback as FeedbackMessage } from "@/features/mentor/i18n";
import { slotTime } from "@/features/sessions/timetableModel";
import { formatDate, formatTimeOnly } from "@/shared/utils/date";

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
  useTranslation("mentor");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [baseVersion, setBaseVersion] = useState(session.updatedAt);
  const pending = useRef(false);
  const formId = useId();

  const [title, setTitle] = useState(session.title || "");
  const [meetingLink, setMeetingLink] = useState(session.meetingLink || "");
  const [recordingLink, setRecordingLink] = useState(
    session.recordingLink || "",
  );
  const [notes, setNotes] = useState(session.notes || "");

  const handleStartEdit = () => {
    setBaseVersion(session.updatedAt);
    setTitle(session.title || "");
    setMeetingLink(session.meetingLink || "");
    setRecordingLink(session.recordingLink || "");
    setNotes(session.notes || "");
    setEditing(true);
    setFeedback(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      pending.current ||
      !editing ||
      !isSessionMentor ||
      session.status === "Cancelled"
    )
      return;
    pending.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      await sessionsApi.updateTeachingDetails(session.id, {
        title: title.trim() || null,
        meetingLink: meetingLink.trim() || null,
        recordingLink: recordingLink.trim() || null,
        notes: notes.trim() || null,
        expectedUpdatedAt: baseVersion,
      });
      setFeedback({
        tone: "success",
        text: mentorMessage("teachingDetailsUpdatedSuccessfully"),
      });
      setEditing(false);
      onSessionUpdated();
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err) });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          <MentorNotice message={feedback.text} />
        </Toast>
      )}

      {/* Main Overview Card */}
      <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <h3 className="text-lg font-semibold text-ink">
            {mentorText("teachingDetails")}
          </h3>
          <div className="flex items-center gap-2">
            {isSessionMentor && !editing && session.status !== "Cancelled" && (
              <Button
                variant="secondary"
                onClick={handleStartEdit}
                className="text-xs"
              >
                <Edit3 className="w-3.5 h-3.5 mr-1" />
                {mentorText("editDetails")}{" "}
              </Button>
            )}
          </div>
        </div>

        {/* Edit Form */}
        {editing ? (
          <form onSubmit={handleSave} className="mt-5 space-y-4">
            <fieldset
              disabled={busy}
              className="m-0 min-w-0 space-y-4 border-0 p-0"
            >
              <legend className="sr-only">
                {mentorText("editTeachingDetails")}
              </legend>
              <div>
                <label
                  htmlFor={`${formId}-title`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {mentorText("sessionTopicTitle")}{" "}
                </label>
                <input
                  id={`${formId}-title`}
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={255}
                  placeholder={mentorText("eGUnit3TechnologyAndInnovations")}
                  className="w-full text-base md:text-sm placeholder:text-ink-muted px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor={`${formId}-meeting`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {mentorText("meetingLinkGoogleMeetZoom")}{" "}
                  </label>
                  <input
                    id={`${formId}-meeting`}
                    type="url"
                    maxLength={500}
                    value={meetingLink}
                    onChange={(e) => setMeetingLink(e.target.value)}
                    placeholder="https://meet.google.com/..."
                    className="w-full text-base md:text-sm placeholder:text-ink-muted px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${formId}-recording`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {mentorText("recordingLink")}{" "}
                  </label>
                  <input
                    id={`${formId}-recording`}
                    type="url"
                    maxLength={500}
                    value={recordingLink}
                    onChange={(e) => setRecordingLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full text-base md:text-sm placeholder:text-ink-muted px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor={`${formId}-notes`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {mentorText("teachingNotesAgenda")}{" "}
                </label>
                <textarea
                  id={`${formId}-notes`}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={4}
                  placeholder={mentorText("notesForStudentsOrTeachingPlan")}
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
                  {mentorText("cancel")}{" "}
                </Button>
                <Button type="submit" disabled={busy}>
                  <Save className="w-4 h-4 mr-1" />
                  {busy ? mentorText("saving2") : mentorText("saveChanges")}
                </Button>
              </div>
            </fieldset>
          </form>
        ) : (
          /* View Details */
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                <Calendar className="w-5 h-5 text-brand-600 flex-shrink-0" />
                <div>
                  <div className="text-[11px] font-medium text-slate-500">
                    {mentorText("date")}{" "}
                  </div>
                  <div className="text-sm font-semibold text-slate-800">
                    {formatDate(session.sessionDate)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                <Clock className="w-5 h-5 text-brand-600 flex-shrink-0" />
                <div>
                  <div className="text-[11px] font-medium text-slate-500">
                    {mentorText("time")}{" "}
                  </div>
                  <div
                    className="text-sm font-semibold text-slate-800"
                    title={`${slotTime(session.startTime)}–${slotTime(session.endTime)}`}
                  >
                    {formatTimeOnly(session.startTime)}–
                    {formatTimeOnly(session.endTime)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                <User className="w-5 h-5 text-brand-600 flex-shrink-0" />
                <div>
                  <div className="text-[11px] font-medium text-slate-500">
                    {mentorText("mentor")}{" "}
                  </div>
                  <div className="break-words text-sm font-semibold text-slate-800 [overflow-wrap:anywhere]">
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
                    {mentorText("onlineClassroom")}{" "}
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
                      {mentorText("noMeetingLinkProvided")}{" "}
                    </p>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 bg-white">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 mb-1">
                  <FileText className="w-4 h-4 text-brand-600" />
                  {mentorText("recordingLink")}{" "}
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
                    {mentorText("noRecordingAvailableYet")}{" "}
                  </p>
                )}
              </div>
            </div>

            {/* Notes */}
            <div className="p-4 rounded-lg border border-slate-200 bg-white">
              <h4 className="text-xs font-semibold text-slate-700 mb-2">
                {mentorText("teachingNotesAgenda")}{" "}
              </h4>
              {session.notes ? (
                <p className="break-words text-xs text-slate-700 whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">
                  {session.notes}
                </p>
              ) : (
                <p className="text-xs text-ink-muted italic">
                  {mentorText("noNotesAddedForThisSession")}{" "}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
