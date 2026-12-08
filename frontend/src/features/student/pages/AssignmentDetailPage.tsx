import { formatDateTime } from "@/shared/utils/date";
import {
  studentText,
  studentSkillName,
  studentMessage,
  StudentNotice,
  type StudentFeedback,
} from "@/features/student/i18n";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Paperclip,
  RotateCcw,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { Button, InlineNotice, StatusBadge, Toast } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { submissionsApi } from "@/features/submissions/api/submissionsApi";
import { SubmissionComments } from "@/features/grades/components/SubmissionComments";
import {
  findCachedAssignment,
  invalidateAssignmentCaches,
  studentClassKeys,
} from "@/features/student/api/studentClassQueries";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import type { AssignmentAttachment } from "@/features/assignments/types";
import type { SubmissionFile } from "@/features/submissions/types";
import { studentSlotPath } from "@/features/student/assignmentNavigation";
import { fileSubmissionState } from "@/features/student/fileSubmissionState";
import { useUnsavedChanges } from "@/shared/hooks/useUnsavedChanges";
import { cn } from "@/shared/utils/cn";
import { downloadBlob, downloadFile } from "@/shared/utils/downloadFile";
import { canPreviewFile } from "@/shared/utils/filePreview";

function getFileExtensionBadge(fileName: string) {
  const ext = fileName.split(".").pop()?.toUpperCase() || "FILE";
  switch (ext) {
    case "PDF":
      return {
        label: "PDF",
        squircle: "bg-red-500 text-white",
        pill: "bg-red-50 text-red-700",
      };
    case "DOC":
    case "DOCX":
      return {
        label: "DOCX",
        squircle: "bg-blue-600 text-white",
        pill: "bg-blue-50 text-blue-700",
      };
    case "XLS":
    case "XLSX":
      return {
        label: "XLSX",
        squircle: "bg-emerald-600 text-white",
        pill: "bg-emerald-50 text-emerald-700",
      };
    case "PPT":
    case "PPTX":
      return {
        label: "PPT",
        squircle: "bg-amber-500 text-white",
        pill: "bg-amber-50 text-amber-700",
      };
    case "ZIP":
    case "RAR":
      return {
        label: "ZIP",
        squircle: "bg-brand-600 text-white",
        pill: "bg-brand-50 text-brand-700",
      };
    case "PNG":
    case "JPG":
    case "JPEG":
    case "WEBP":
      return {
        label: "IMG",
        squircle: "bg-teal-600 text-white",
        pill: "bg-teal-50 text-teal-700",
      };
    case "MP3":
    case "WAV":
      return {
        label: "AUDIO",
        squircle: "bg-sky-600 text-white",
        pill: "bg-sky-50 text-sky-700",
      };
    default:
      return {
        label: ext.slice(0, 5),
        squircle: "bg-slate-600 text-white",
        pill: "bg-surface-muted text-ink-muted",
      };
  }
}

function generateDemoSubmission(
  title: string,
  className = "ELE-01",
  format: "pdf" | "docx" = "pdf",
) {
  const isClimate =
    title.toLowerCase().includes("climate") ||
    title.toLowerCase().includes("energy");

  let essayText = "";
  let documentBody = "";
  const studentName = "Nguyen Van An";
  const studentId = "HELIX-2026-ST01";
  const sanitizedTitle = title.replace(/[^a-zA-Z0-9]/g, "_");
  const dateStr = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  if (isClimate) {
    essayText = `Academic Essay Submission: Renewable Energy Adoption in Developing Nations
Author: ${studentName} (Student ID: ${studentId})
Class: ${className} · Mentor: Le Hoang Nam

Executive Summary & Key Arguments:
1. Distributed Clean Energy: Developing economies hold abundant solar irradiance and wind resources that bypass capital-heavy traditional centralized grids.
2. Feed-in Tariffs & Green Financing: Well-structured tariff guarantees mitigate risk and attract foreign green investment capital.
3. Domestic Capacity Building: Training local technicians creates sustainable technical stewardship and reduces long-term maintenance overhead.

The comprehensive argumentative essay with bibliographical data is attached in the accompanying document.`;

    documentBody = `HELIX LANGUAGE ACADEMY - COURSEWORK SUBMISSION
============================================================
COURSEWORK: ${title}
STUDENT: ${studentName} (${studentId})
CLASS: ${className}
DATE: ${dateStr}
WORD COUNT: 220 words
============================================================

1. INTRODUCTION & PROBLEM STATEMENT
Developing nations face a dual challenge: meeting escalating energy demands fueled by industrialization while simultaneously honoring international carbon reduction commitments under the Paris Agreement. Traditional reliance on fossil fuels, while historically expedient, imposes debilitating environmental and macroeconomic vulnerabilities.

2. POLICY RECOMMENDATIONS & TECHNOLOGICAL ROADMAP
A. Distributed Micro-Grid Infrastructure: Rather than financing obsolete centralized fossil-fuel power grids, developing governments should incentivize localized solar-plus-storage mini-grids in rural regions.
B. Financial De-risking Mechanisms: Sovereign green bonds paired with international multilateral development bank guarantees reduce initial weighted average cost of capital (WACC).
C. Community Workforce Development: Establishing vocational training certifications for regional technicians guarantees lifecycle durability of installed photovoltaic assets.

3. CONCLUSION
Renewable energy transition represents not merely an environmental obligation, but a prime catalyst for sustainable economic sovereignty in developing economies.

============================================================
Submitted via Helix Student Learning Portal`;
  } else {
    essayText = `Dear Mr. Le Hoang Nam,

My name is ${studentName} (Student ID: ${studentId}), and I am currently enrolled in the ${className} cohort at Helix Language Academy. I was born and raised in Da Nang, a coastal city celebrated for its coastline, iconic bridges, and welcoming community.

My primary objective for this semester is to overcome my anxiety in English academic communication and build a solid foundation in grammatical structures and academic writing. Through Helix's blended learning approach, I have dedicated 45 minutes every evening to completing interactive modules, practicing vocabulary, and reviewing mentor feedback. My goal is to pass the semester evaluation with an 8.5+ score and attain the CEFR B1 benchmark.

Attached is my comprehensive introductory essay and 12-week study plan document. I look forward to your guidance and constructive feedback!

Respectfully submitted,
${studentName}`;

    documentBody = `HELIX LANGUAGE ACADEMY - COURSEWORK SUBMISSION
============================================================
ASSIGNMENT: ${title}
STUDENT: ${studentName} (${studentId})
CLASS: ${className}
SUBMISSION DATE: ${dateStr}
WORD COUNT: 185 words
STATUS: Official Student Coursework Submission
============================================================

1. INTRODUCTION & BACKGROUND
My name is Nguyen Van An, a first-year student enrolled in the English language development curriculum at Helix Academy. This document serves as my official coursework submission addressing all rubric criteria set forth in the course syllabus.

2. LEARNING GOALS & ACADEMIC PLAN
A. Linguistic Foundations: Consolidating complex sentence structures, passive voice, and academic lexical density.
B. Daily Blended Routine: 45 minutes daily dedicated to interactive grammar exercises and authentic listening comprehension.
C. Measurable Target: Attain the CEFR B1 proficiency benchmark with an 8.5+ semester coursework score.

3. REFLECTION & COMMITMENT
I am committed to active participation in all live mentor workshops, timely submission of homework, and incorporating weekly instructor feedback into my writing revisions.

============================================================
Verified Submission via Helix Student Portal`;
  }

  let sampleFile: File;
  if (format === "docx") {
    const blob = new Blob([documentBody], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    sampleFile = new File(
      [blob],
      `${studentName.replace(/\s+/g, "_")}_${sanitizedTitle}.docx`,
      {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        lastModified: Date.now(),
      },
    );
  } else {
    const cleanTitle = title.replace(/[()\\\/]/g, " ");
    const streamContent = `BT
/F1 16 Tf
50 730 Td
(HELIX LANGUAGE ACADEMY - STUDENT SUBMISSION) Tj
0 -26 Td
/F1 12 Tf
(Assignment: ${cleanTitle}) Tj
0 -18 Td
(Student: ${studentName} | Class: ${className}) Tj
0 -18 Td
(Submission Date: ${dateStr}) Tj
0 -30 Td
/F1 14 Tf
(STUDENT ESSAY & LEARNING OBJECTIVES) Tj
0 -22 Td
/F1 10 Tf
(1. Introduction: My name is Nguyen Van An, attending Elementary English at Helix.) Tj
0 -16 Td
(2. Objective: Mastering grammar structures and verbal fluency for CEFR B1.) Tj
0 -16 Td
(3. Habit: 45 minutes daily dedicated to interactive exercises and vocabulary.) Tj
0 -16 Td
(4. Action Plan: Completing coursework assignments and attending mentor workshops.) Tj
0 -30 Td
(Status: Verified Academic Submission via Helix Student Portal) Tj
ET`;

    const streamLength = streamContent.length;
    const pdfString = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
4 0 obj
<< /Length ${streamLength} >>
stream
${streamContent}
endstream
endobj
5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
xref
0 6
0000000000 65535 f 
0000000010 00000 n 
0000000060 00000 n 
0000000117 00000 n 
0000000234 00000 n 
0000000${(300 + streamLength).toString().padStart(3, "0")} 00000 n 
trailer
<< /Size 6 /Root 1 0 R >>
startxref
${400 + streamLength}
%%EOF`;

    const blob = new Blob([pdfString], { type: "application/pdf" });
    sampleFile = new File(
      [blob],
      `${studentName.replace(/\s+/g, "_")}_${sanitizedTitle}.pdf`,
      {
        type: "application/pdf",
        lastModified: Date.now(),
      },
    );
  }

  return { textResponse: essayText, sampleFile };
}

export default function AssignmentDetailPage() {
  const { assignmentId } = useParams();
  return <AssignmentDetail key={assignmentId} assignmentId={assignmentId} />;
}

function AssignmentDetail({ assignmentId }: { assignmentId?: string }) {
  useTranslation("studentAssignments");
  const queryClient = useQueryClient();
  const location = useLocation();
  const showDemoPreset =
    new URLSearchParams(location.search).get("demo") === "1";
  const assignmentIdNumber = Number(assignmentId);
  const validId =
    /^\d+$/.test(assignmentId ?? "") &&
    Number.isSafeInteger(assignmentIdNumber) &&
    assignmentIdNumber > 0;

  const [textResponse, setTextResponse] = useState("");
  const [commentDirty, setCommentDirty] = useState(false);
  const [commentPosting, setCommentPosting] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState(0);
  const [withdrawing, setWithdrawing] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<StudentFeedback | null>(null);
  const mutationLock = useRef(false);
  const fileLock = useRef(false);
  const [openingFile, setOpeningFile] = useState(false);
  const request = useRef<{ text: string; files: File[]; key: string } | null>(
    null,
  );
  const navigation = useUnsavedChanges(
    busy || commentDirty || Boolean(textResponse.trim() || files.length),
  );

  const cached = validId
    ? findCachedAssignment(queryClient, assignmentIdNumber)
    : null;

  const resource = useApiResource(
    async (signal) => {
      const page = await assignmentsApi.list(
        { assignmentId: assignmentIdNumber, pageNumber: 1, pageSize: 1 },
        { signal },
      );
      const assignment = pageItems(page).find(
        (item) => String(item.id) === String(assignmentId),
      );
      if (!assignment) {
        throw new ApiError({
          message: studentText("assignmentNotFound"),
          status: 404,
        });
      }
      return assignment;
    },
    [assignmentIdNumber],
    {
      enabled: validId,
      queryKey: studentClassKeys.assignment(assignmentIdNumber),
      staleTime: 60_000,
      initialData: cached?.data,
      initialDataUpdatedAt: cached?.updatedAt,
    },
  );

  const attachments = useApiResource(
    (signal) => assignmentsApi.attachments(assignmentIdNumber, { signal }),
    [assignmentIdNumber],
    {
      enabled: validId,
      queryKey: studentClassKeys.assignmentAttachments(assignmentIdNumber),
      staleTime: 60_000,
    },
  );

  const assignment = resource.data;
  const state = assignment ? fileSubmissionState(assignment) : null;
  const current = state?.current;

  const addFiles = (newFiles: FileList | null) => {
    if (busy || !newFiles || newFiles.length === 0) return;
    const maxFiles = assignment?.maxSubmissionFiles || 3;

    const accepted: File[] = [];
    for (let i = 0; i < newFiles.length; i++) {
      const file = newFiles[i];
      if (file.size === 0) {
        setNotice({
          tone: "danger",
          text: studentMessage("fileIsEmpty", { fileName: file.name }),
        });
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        setNotice({
          tone: "danger",
          text: studentMessage("fileExceedsThe10MbLimit", {
            fileName: file.name,
          }),
        });
        continue;
      }
      if (files.length + accepted.length >= maxFiles) {
        setNotice({
          tone: "danger",
          text: studentMessage("youCanUploadAMaximumOfFiles", {
            count: maxFiles,
          }),
        });
        break;
      }
      accepted.push(file);
    }

    if (accepted.length > 0) {
      setFiles((prev) => [...prev, ...accepted]);
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleOpenConfirm = () => {
    if (busy) return;
    if (!textResponse.trim() && files.length === 0) {
      setNotice({
        tone: "danger",
        text: studentMessage("pleaseProvideEitherATextResponseOrAt"),
      });
      return;
    }
    setConfirmSubmitOpen(true);
  };

  const executeSubmit = async () => {
    if (mutationLock.current || !assignment) return;
    if (!fileSubmissionState(assignment).canSubmit) {
      setConfirmSubmitOpen(false);
      setNotice({
        tone: "danger",
        text: studentMessage("thisAssignmentIsNoLongerAcceptingASubmission"),
      });
      return;
    }
    if (!textResponse.trim() && !files.length) return;
    mutationLock.current = true;
    setBusy(true);
    setConfirmSubmitOpen(false);
    const text = textResponse.trim();
    if (
      !request.current ||
      request.current.text !== text ||
      request.current.files.length !== files.length ||
      request.current.files.some((file, index) => file !== files[index])
    ) {
      request.current = { text, files: [...files], key: crypto.randomUUID() };
    }
    try {
      await submissionsApi.create(
        {
          assignmentId: assignmentIdNumber,
          textResponse: textResponse.trim() || undefined,
          files,
          idempotencyKey: request.current.key,
        },
        (event) =>
          setProgress(
            event.total ? Math.round((event.loaded * 100) / event.total) : 0,
          ),
      );
      setTextResponse("");
      setFiles([]);
      request.current = null;
      setNotice({
        tone: "success",
        text: studentMessage("yourAssignmentHasBeenSubmittedSuccessfully"),
      });
      invalidateAssignmentCaches(
        queryClient,
        assignmentIdNumber,
        assignment.classId,
      );
      resource.reload();
    } catch (error) {
      setNotice({
        tone: "danger",
        text: studentMessage("submissionFailedYourDraftIsPreserved", {
          error: getErrorMessage(normalizeApiError(error)),
        }),
      });
    } finally {
      mutationLock.current = false;
      setBusy(false);
      setProgress(0);
    }
  };

  const withdraw = async () => {
    if (!current || mutationLock.current || !state?.canWithdraw) return;
    mutationLock.current = true;
    setBusy(true);
    try {
      await submissionsApi.withdraw(current.id, current.updatedAt);
      setWithdrawing(false);
      setNotice({
        tone: "success",
        text: studentMessage("submissionHasBeenWithdrawnYouMaySubmitAgain"),
      });
      invalidateAssignmentCaches(
        queryClient,
        assignmentIdNumber,
        assignment?.classId,
      );
      resource.reload();
    } catch (error) {
      setNotice({
        tone: "danger",
        text: normalizeApiError(error),
      });
    } finally {
      mutationLock.current = false;
      setBusy(false);
    }
  };

  const handleFillDemo = (format: "pdf" | "docx" = "pdf") => {
    const demo = generateDemoSubmission(
      assignment?.title || "",
      assignment?.className,
      format,
    );
    setTextResponse(demo.textResponse);
    setFiles([demo.sampleFile]);
    setNotice({
      tone: "success",
      text: studentMessage("loadedSampleResponseAndAttachedFileClickSubmit", {
        fileName: demo.sampleFile.name,
      }),
    });
  };

  const handleDownloadSampleFile = (format: "pdf" | "docx" = "pdf") => {
    const demo = generateDemoSubmission(
      assignment?.title || "",
      assignment?.className,
      format,
    );
    downloadBlob(demo.sampleFile, demo.sampleFile.name);
    setNotice({
      tone: "info",
      text: studentMessage("downloadedSampleFileYouCanDragAndDrop", {
        fileName: demo.sampleFile.name,
      }),
    });
  };

  const handleClearDraft = () => {
    setTextResponse("");
    setFiles([]);
    setNotice({
      tone: "info",
      text: studentMessage("draftResponseCleared"),
    });
  };

  const handleResetDemoSubmission = async () => {
    if (!current || busy) return;
    setBusy(true);
    try {
      await submissionsApi.withdraw(current.id, current.updatedAt);
      const demo = generateDemoSubmission(
        assignment?.title || "",
        assignment?.className,
        "pdf",
      );
      setTextResponse(demo.textResponse);
      setFiles([demo.sampleFile]);
      setNotice({
        tone: "success",
        text: studentMessage(
          "demoResetSuccessfullySubmissionFormIsReopenedWith",
        ),
      });
      invalidateAssignmentCaches(
        queryClient,
        assignmentIdNumber,
        assignment?.classId,
      );
      resource.reload();
    } catch (error) {
      setNotice({
        tone: "danger",
        text: normalizeApiError(error),
      });
    } finally {
      setBusy(false);
    }
  };

  const openFile = async (
    loadUrl: () => Promise<string>,
    filename: string,
    download: boolean,
  ) => {
    if (fileLock.current) return;
    fileLock.current = true;
    setOpeningFile(true);
    const preview = download ? null : window.open("about:blank", "_blank");
    if (preview) preview.opener = null;
    try {
      if (download) await downloadFile(await loadUrl(), filename);
      else {
        if (!preview)
          throw new Error(studentText("allowPopUpsToPreviewThisFile"));
        preview.location.replace(await loadUrl());
      }
    } catch (error) {
      preview?.close();
      setNotice({ tone: "danger", text: normalizeApiError(error) });
    } finally {
      fileLock.current = false;
      setOpeningFile(false);
    }
  };

  const openAttachment = (item: AssignmentAttachment, download = false) =>
    openFile(
      () =>
        download
          ? assignmentsApi.attachmentDownload(assignmentIdNumber, item.id)
          : assignmentsApi.attachmentAccess(assignmentIdNumber, item.id),
      item.fileName,
      download,
    );

  const openSubmissionFile = (item: SubmissionFile, download = false) => {
    if (!current) return;
    return openFile(
      async () =>
        (
          await (download
            ? submissionsApi.fileDownload(current.id, item.id)
            : submissionsApi.fileAccess(current.id, item.id))
        ).url,
      item.fileName,
      download,
    );
  };

  if (!validId)
    return (
      <ErrorState error={{ message: studentText("assignmentNotFound") }} />
    );
  if (resource.loading) {
    return (
      <main className="mx-auto min-w-0 max-w-[1440px]">
        <SkeletonState rows={5} />
      </main>
    );
  }
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  if (!assignment)
    return (
      <ErrorState error={{ message: studentText("assignmentNotFound") }} />
    );
  if (assignment.hasInteractiveExercise)
    return (
      <Navigate to={`/student/assignments/${assignment.id}/exercise`} replace />
    );

  const { isPastDue, canSubmit, canWithdraw, maxAttempts } = state!;
  const backPath = assignment.sessionId
    ? `${studentSlotPath(assignment.classId, assignment.sessionId)}?view=tasks`
    : `/student/classes/${assignment.classId}?view=tasks`;
  const attachmentList = attachments.data ?? [];
  const returned = current?.status === "Returned";
  const grade = returned ? current?.currentGrade : null;
  const submittedLate =
    current?.status === "Late" ||
    Boolean(
      current?.submittedAt &&
        Date.parse(current.submittedAt) > Date.parse(assignment.deadline),
    );
  const gradePercent =
    grade && assignment.maxScore > 0
      ? Math.round((grade.score / assignment.maxScore) * 100)
      : null;

  return (
    <main className="mx-auto min-w-0 max-w-[1440px] space-y-5 pb-20 lg:pb-8">
      {/* 1 · Clean Unified Header (matches MyCoursesPage & SessionWorkspacePage) */}
      <header className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <Link
            to={backPath}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg pr-2 font-medium text-ink-muted transition-colors hover:text-brand-700"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{studentText("backToSlot")}</span>
          </Link>
          <span aria-hidden="true" className="text-ink-subtle">
            ·
          </span>
          <span className="font-semibold text-ink">{assignment.className}</span>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <h1 className="break-words text-2xl font-bold tracking-tight text-ink">
              {assignment.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted sm:text-sm">
              <span>{studentSkillName(assignment.skillAreaName)}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {assignment.maxScore} {studentText("pts")}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-ink-subtle" aria-hidden />
                {studentText("due")} {formatDateTime(assignment.deadline)}
              </span>
            </div>
          </div>

          {/* Single truthful student-facing status pill (never shouts Past Due on submitted work) */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {grade && (
              <span className="inline-flex items-center rounded-full bg-brand-50 px-3 py-1 text-xs font-bold tabular-nums text-brand-700">
                {grade.score} / {assignment.maxScore} {studentText("pts")}
              </span>
            )}
            {current ? (
              returned ? (
                <StatusBadge status="Returned" />
              ) : submittedLate ? (
                <span className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                  {studentText("submittedLateStatus")}
                </span>
              ) : (
                <StatusBadge status={current.status} />
              )
            ) : isPastDue ? (
              <span className="inline-flex items-center rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
                {studentText("overdue")}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
                {studentText("notSubmitted")}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* 2 · Balanced 2-Column Workspace */}
      <div className="grid min-w-0 grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left Column: Instructions + Reference Files (only when present) + Guidelines (only when submitting) */}
        <div className="min-w-0 space-y-5 lg:col-span-5">
          <section className="space-y-4 rounded-2xl border border-line bg-surface p-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
              {studentText("assignmentInstructions")}
            </h2>
            <div className="whitespace-pre-line break-words text-sm leading-relaxed text-ink">
              {assignment.instructions ||
                studentText("noDetailedInstructionsProvidedByMentor")}
            </div>

            {/* Only render Mentor Reference Materials when attachments exist or error */}
            {attachments.error ? (
              <div className="border-t border-line pt-4">
                <ErrorState
                  error={attachments.error}
                  onRetry={attachments.reload}
                />
              </div>
            ) : attachmentList.length > 0 ? (
              <div className="space-y-3 border-t border-line pt-4">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-subtle">
                  <Paperclip className="h-3.5 w-3.5" aria-hidden />
                  <span>
                    {studentText("mentorReferenceMaterials")}
                    {attachmentList.length})
                  </span>
                </h3>
                <ul className="space-y-2">
                  {attachmentList.map((item) => {
                    const badge = getFileExtensionBadge(item.fileName);
                    return (
                      <li
                        key={item.id}
                        className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn(
                              "inline-flex h-8 min-w-[44px] shrink-0 items-center justify-center rounded-lg px-1.5 text-[10px] font-bold uppercase",
                              badge.squircle,
                            )}
                          >
                            {badge.label}
                          </span>
                          <span
                            className="min-w-0 truncate text-xs font-semibold text-ink"
                            title={item.fileName}
                          >
                            {item.fileName}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center justify-end gap-1.5">
                          {canPreviewFile(item.fileName) && (
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={Eye}
                              disabled={openingFile}
                              onClick={() => openAttachment(item)}
                              title={studentText("viewFileInANewTab")}
                              className="h-8 px-2.5 text-xs"
                            >
                              {studentText("viewFile")}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            icon={Download}
                            disabled={openingFile}
                            aria-label={studentText("download", {
                              fileName: item.fileName,
                            })}
                            onClick={() => openAttachment(item, true)}
                            title={studentText("downloadFile")}
                            className="h-8 px-2.5 text-xs"
                          >
                            {studentText("download2")}
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {/* Submission guidelines only matter while the student can submit */}
            {canSubmit && (
              <div className="space-y-2 border-t border-line pt-4 text-xs text-ink-muted">
                <h3 className="flex items-center gap-1.5 font-semibold text-ink">
                  <AlertCircle
                    className="h-4 w-4 text-brand-600"
                    aria-hidden="true"
                  />
                  <span>{studentText("submissionGuidelines")}</span>
                </h3>
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    {studentText("maximumFileLimit")}{" "}
                    <strong className="font-semibold text-ink">
                      {assignment.maxSubmissionFiles || 3}{" "}
                      {studentText("fileS")}
                    </strong>{" "}
                    {studentText("upTo10MbPerFile")}
                  </li>
                  <li>
                    {studentText("resubmissionPolicy")}{" "}
                    <strong className="font-semibold text-ink">
                      {assignment.allowResubmission
                        ? studentText("allowedBeforeDeadlineMaxTotalAttempts", {
                            count: maxAttempts,
                          })
                        : studentText(
                            "singleSubmissionOnlyResubmissionNotPermitted",
                          )}
                    </strong>
                    .
                  </li>
                  {assignment.latePenaltyPercent > 0 && (
                    <li>
                      {studentText("latePenalty")}{" "}
                      <strong className="font-semibold text-ink">
                        {assignment.latePenaltyPercent}%
                      </strong>{" "}
                      {studentText("penaltyWhenSubmittedAfterDeadline")}
                    </li>
                  )}
                </ul>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Grade & Feedback (when returned) + Submission View or Composer + Discussion */}
        <div className="min-w-0 space-y-5 lg:col-span-7">
          {/* Returned Grade & Mentor Feedback Card */}
          {returned && grade && (
            <section className="space-y-4 rounded-2xl border border-emerald-200 bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white shadow-xs">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
                      {studentText("evaluationResult")}
                    </h2>
                    <div className="mt-0.5 flex items-baseline gap-2">
                      <strong className="text-2xl font-bold tabular-nums text-ink">
                        {grade.score}
                      </strong>
                      <span className="text-sm font-medium text-ink-muted">
                        / {assignment.maxScore} {studentText("pts")}
                      </span>
                      {gradePercent !== null && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold tabular-nums text-emerald-700">
                          {gradePercent}%
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                {grade.gradedAt && (
                  <span className="text-xs tabular-nums text-ink-muted">
                    {studentText("gradeDate")}: {formatDateTime(grade.gradedAt)}
                  </span>
                )}
              </div>

              {grade.feedback && (
                <div className="space-y-1.5 border-t border-line pt-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
                    {studentText("mentorFeedback")}
                  </h3>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">
                    {grade.feedback}
                  </p>
                </div>
              )}

              {grade.changeReason && (
                <p className="border-t border-line pt-3 text-xs text-ink-muted">
                  <span className="font-semibold text-ink">
                    {studentText("adjustmentNote")}
                  </span>{" "}
                  {grade.changeReason}
                </p>
              )}
            </section>
          )}

          {/* Submission Panel */}
          <section className="space-y-5 rounded-2xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-ink">
                  {studentText("yourSubmission")}
                </h2>
                {current && maxAttempts > 1 && (
                  <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold tabular-nums text-ink-muted">
                    {studentText("attemptOf", {
                      number: current.attemptNumber || 1,
                      total: maxAttempts,
                    })}
                  </span>
                )}
              </div>
              {current?.submittedAt && (
                <span className="text-xs tabular-nums text-ink-muted">
                  {studentText("submittedAt")}{" "}
                  <strong className="font-semibold text-ink">
                    {formatDateTime(current.submittedAt)}
                  </strong>
                </span>
              )}
            </div>

            {/* State 1: Already Submitted */}
            {current ? (
              <div className="space-y-4">
                {!returned && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                    <span>{studentText("submissionLockedNotice")}</span>
                  </div>
                )}

                {current.textResponse && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
                      {studentText("yourTextResponse")}
                    </h3>
                    <div className="whitespace-pre-wrap break-words rounded-xl border border-line bg-surface-muted/50 p-4 text-sm leading-relaxed text-ink">
                      {current.textResponse}
                    </div>
                  </div>
                )}

                {current.files.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
                      {studentText("uploadedFiles")}
                      {current.files.length})
                    </h3>
                    <ul className="space-y-2">
                      {current.files.map((file) => {
                        const badge = getFileExtensionBadge(file.fileName);
                        return (
                          <li
                            key={file.id}
                            className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={cn(
                                  "inline-flex h-8 min-w-[44px] shrink-0 items-center justify-center rounded-lg px-1.5 text-[10px] font-bold uppercase",
                                  badge.squircle,
                                )}
                              >
                                {badge.label}
                              </span>
                              <span
                                className="min-w-0 truncate text-xs font-semibold text-ink"
                                title={file.fileName}
                              >
                                {file.fileName}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center justify-end gap-1.5">
                              {canPreviewFile(file.fileName) && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  icon={Eye}
                                  disabled={openingFile}
                                  onClick={() => openSubmissionFile(file)}
                                  title={studentText("viewFileInANewTab")}
                                  className="h-8 px-2.5 text-xs"
                                >
                                  {studentText("viewFile")}
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                icon={Download}
                                disabled={openingFile}
                                onClick={() => openSubmissionFile(file, true)}
                                title={studentText("downloadFile")}
                                className="h-8 px-2.5 text-xs"
                              >
                                {studentText("download2")}
                              </Button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {showDemoPreset && (
                  <details className="border-t border-line pt-4 text-xs">
                    <summary className="cursor-pointer font-medium text-ink">
                      {studentText("demoPreset")}
                    </summary>
                    <div className="mt-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-ink">
                          {studentText("demoControlsSubmissionActive")}
                        </span>
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-emerald-800">
                          {studentText("liveOnServer")}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-ink-muted">
                        {studentText("yourWorkIsRecordedOnTheServerAnd")}
                      </p>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={RotateCcw}
                        disabled={busy}
                        onClick={handleResetDemoSubmission}
                        className="w-full"
                      >
                        {busy
                          ? studentText("resetting")
                          : studentText("withdrawReloadSampleForDemo")}
                      </Button>
                    </div>
                  </details>
                )}

                {canWithdraw && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                    <p className="text-xs text-ink-muted">
                      {studentText("youMayWithdrawYourWorkAndResubmitBefore")}
                    </p>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={Trash2}
                      onClick={() => setWithdrawing(true)}
                      className="text-red-600 hover:border-red-300 hover:text-red-700"
                    >
                      {studentText("withdrawSubmission")}
                    </Button>
                  </div>
                )}
              </div>
            ) : canSubmit ? (
              /* State 2: Form to Write / Upload & Submit */
              <div className="space-y-5">
                {showDemoPreset && (
                  <details className="rounded-xl border border-line bg-surface-muted/50 p-3.5">
                    <summary className="cursor-pointer text-xs font-semibold text-ink">
                      {studentText("demoPreset")}
                    </summary>
                    <div className="mt-3 space-y-3">
                      <p className="text-xs text-ink-muted">
                        {studentText("fillASampleEssayAndAttachADemo")}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busy}
                          onClick={() => handleFillDemo("pdf")}
                        >
                          {studentText("fillSampleAttachPdf")}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={FileText}
                          disabled={busy}
                          onClick={() => handleFillDemo("docx")}
                        >
                          {studentText("attachWordDocx")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          icon={Download}
                          disabled={busy}
                          onClick={() => handleDownloadSampleFile("pdf")}
                        >
                          {studentText("downloadSampleFile")}
                        </Button>
                        {(textResponse.trim() || files.length > 0) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={RotateCcw}
                            disabled={busy}
                            onClick={handleClearDraft}
                            className="ml-auto"
                          >
                            {studentText("clearDraft")}
                          </Button>
                        )}
                      </div>
                    </div>
                  </details>
                )}

                <div>
                  <label
                    htmlFor="student-text-response"
                    className="mb-1.5 block text-xs font-semibold text-ink"
                  >
                    {studentText("writtenResponseOptional")}
                  </label>
                  <textarea
                    id="student-text-response"
                    rows={6}
                    disabled={busy}
                    value={textResponse}
                    onChange={(e) => setTextResponse(e.target.value)}
                    placeholder={studentText(
                      "typeYourAnswerOrAddCommentsForYour",
                    )}
                    className="w-full rounded-xl border border-line-dark bg-surface p-3.5 text-sm leading-relaxed text-ink placeholder:text-ink-subtle outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">
                    {studentText("attachFiles")}
                    {files.length}/{assignment.maxSubmissionFiles || 3})
                  </label>
                  <label
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      addFiles(event.dataTransfer.files);
                    }}
                    className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line-dark bg-surface-muted/40 p-6 text-center transition-colors hover:border-brand-500 hover:bg-brand-50/40"
                  >
                    <span className="mb-2.5 grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600">
                      <Upload className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="text-sm font-semibold text-ink">
                      {studentText("clickToBrowseOrDropFilesHere")}
                    </span>
                    <span className="mt-1 text-xs text-ink-muted">
                      {studentText("pdfDocxTxtImagesUpTo10Mb")}
                    </span>
                    <input
                      type="file"
                      multiple
                      disabled={busy}
                      className="sr-only"
                      onChange={(e) => {
                        addFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>

                {files.length > 0 && (
                  <div className="space-y-2">
                    <span className="block text-xs font-bold uppercase tracking-wider text-ink-subtle">
                      {studentText("readyToUpload")}
                    </span>
                    <ul className="space-y-2">
                      {files.map((file, idx) => {
                        const badge = getFileExtensionBadge(file.name);
                        return (
                          <li
                            key={`${file.name}-${idx}`}
                            className="flex items-center justify-between gap-2.5 rounded-xl border border-line bg-surface-muted/50 px-3 py-2 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={cn(
                                  "inline-flex h-7 min-w-[40px] shrink-0 items-center justify-center rounded-lg px-1.5 text-[10px] font-bold uppercase",
                                  badge.squircle,
                                )}
                              >
                                {badge.label}
                              </span>
                              <span className="truncate font-semibold text-ink">
                                {file.name}
                              </span>
                              <span className="shrink-0 tabular-nums text-ink-muted">
                                ({Math.max(1, Math.round(file.size / 1024))}{" "}
                                {studentText("kb")}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => removeFile(idx)}
                              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-red-50 hover:text-red-700"
                              title={studentText("removeFile")}
                              aria-label={studentText("removeFile")}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {busy && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold text-ink">
                      <span>{studentText("uploadingSubmission")}</span>
                      <span className="tabular-nums">{progress}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className="h-full rounded-full bg-brand-600 transition-all duration-200"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex justify-end border-t border-line pt-4">
                  <Button
                    icon={Send}
                    disabled={
                      busy || (!textResponse.trim() && files.length === 0)
                    }
                    onClick={handleOpenConfirm}
                    className="w-full sm:w-auto sm:min-w-[180px]"
                  >
                    {busy
                      ? studentText("submitting", { progress })
                      : studentText("submitAssignment")}
                  </Button>
                </div>
              </div>
            ) : (
              /* State 3: Closed or cannot submit */
              <InlineNotice
                tone={isPastDue ? "warning" : "info"}
                title={
                  state!.remainingAttempts === 0
                    ? studentText("noSubmissionAttemptsRemain")
                    : studentText("submissionsAreClosed")
                }
              >
                {state!.remainingAttempts === 0
                  ? studentText("thePermittedAttemptsForThisAssignmentHaveBeen")
                  : isPastDue
                    ? studentText("theDeadlineForThisAssignmentHasExpiredAnd")
                    : studentText(
                        "thisAssignmentIsCurrentlyNotAcceptingSubmissions",
                      )}
              </InlineNotice>
            )}
          </section>

          {/* Returned Submission Discussion */}
          {returned && current && (
            <SubmissionComments
              key={current.id}
              submissionId={current.id}
              onDirtyChange={setCommentDirty}
              onBusyChange={setCommentPosting}
            />
          )}
        </div>
      </div>

      <ConfirmDialog
        open={navigation.state === "blocked"}
        title={studentText("leaveTheAssignment")}
        description={studentText("unsentTextCommentsAndSelectedFilesWillBe")}
        confirmLabel={studentText("leavePage")}
        cancelLabel={studentText("stay")}
        busy={busy || commentPosting}
        onCancel={() => navigation.state === "blocked" && navigation.reset()}
        onConfirm={() => navigation.state === "blocked" && navigation.proceed()}
      />

      <ConfirmDialog
        open={confirmSubmitOpen}
        title={studentText("readyToSubmitYourAssignment")}
        description={
          studentText("youAreAboutToSubmitFileS", { count: files.length }) +
          (textResponse.trim() ? studentText("andAWrittenTextResponse") : ".") +
          (!assignment.allowResubmission
            ? studentText("noticeThisAssignmentDoesNotPermitResubmissionOnce")
            : studentText("youMayModifyOrResubmitYourWorkBefore"))
        }
        confirmLabel={studentText("confirmSubmit")}
        tone="primary"
        busy={busy}
        onCancel={() => setConfirmSubmitOpen(false)}
        onConfirm={executeSubmit}
      />

      <ConfirmDialog
        open={withdrawing}
        title={studentText("withdrawCurrentSubmission")}
        description={studentText("yourSubmittedFilesWillBeRemovedFromThe")}
        confirmLabel={studentText("withdraw")}
        tone="danger"
        busy={busy}
        onCancel={() => setWithdrawing(false)}
        onConfirm={withdraw}
      />

      {notice && (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          <StudentNotice message={notice.text} />
        </Toast>
      )}
    </main>
  );
}
