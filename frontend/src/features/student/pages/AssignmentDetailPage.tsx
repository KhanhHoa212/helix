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
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Paperclip,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import {
  Button,
  InlineNotice,
  PageHeader,
  StatusBadge,
  Toast,
} from "@/components/ui";

function getFileExtensionBadge(fileName: string) {
  const ext = fileName.split(".").pop()?.toUpperCase() || "FILE";
  switch (ext) {
    case "PDF":
      return { label: "PDF", style: "bg-red-50 text-red-700 border-red-200" };
    case "DOC":
    case "DOCX":
      return {
        label: "DOCX",
        style: "bg-blue-50 text-blue-700 border-blue-200",
      };
    case "XLS":
    case "XLSX":
      return {
        label: "EXCEL",
        style: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "PPT":
    case "PPTX":
      return {
        label: "PPT",
        style: "bg-amber-50 text-amber-700 border-amber-200",
      };
    case "ZIP":
    case "RAR":
      return {
        label: "ZIP",
        style: "bg-purple-50 text-purple-700 border-purple-200",
      };
    case "PNG":
    case "JPG":
    case "JPEG":
      return {
        label: "IMG",
        style: "bg-teal-50 text-teal-700 border-teal-200",
      };
    case "MP3":
    case "WAV":
      return { label: "AUDIO", style: "bg-sky-50 text-sky-700 border-sky-200" };
    default:
      return {
        label: ext,
        style: "bg-slate-50 text-slate-700 border-slate-200",
      };
  }
}
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { submissionsApi } from "@/features/submissions/api/submissionsApi";
import { SubmissionComments } from "@/features/grades/components/SubmissionComments";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import type { AssignmentAttachment } from "@/features/assignments/types";
import type { SubmissionFile } from "@/features/submissions/types";
import { studentSlotPath } from "@/features/student/assignmentNavigation";
import { fileSubmissionState } from "@/features/student/fileSubmissionState";
import { useUnsavedChanges } from "@/shared/hooks/useUnsavedChanges";
import { downloadFile } from "@/shared/utils/downloadFile";
import { canPreviewFile } from "@/shared/utils/filePreview";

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
    // Default / Personal Introduction Essay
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
    // PDF format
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
  const navigate = useNavigate();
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
    [assignmentId],
    { enabled: validId },
  );

  const attachments = useApiResource(
    (signal) => assignmentsApi.attachments(assignmentIdNumber, { signal }),
    [assignmentIdNumber],
    { enabled: validId },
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
      resource.reload();
    } catch (error) {
      // Preserve inputs in state if network fails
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
    const url = URL.createObjectURL(demo.sampleFile);
    const a = document.createElement("a");
    a.href = url;
    a.download = demo.sampleFile.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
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
    return <ErrorState error={{ message: "Invalid assignment." }} />;
  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  if (!assignment)
    return <ErrorState error={{ message: "Assignment not found." }} />;
  if (assignment.hasInteractiveExercise)
    return (
      <Navigate to={`/student/assignments/${assignment.id}/exercise`} replace />
    );

  // Business rule evaluations
  const { isPastDue, canSubmit, canWithdraw, maxAttempts } = state!;

  return (
    <main className="grid gap-6">
      {/* Navigation Header */}
      <div>
        <Button
          size="sm"
          variant="ghost"
          icon={ArrowLeft}
          onClick={() =>
            navigate(
              assignment.sessionId
                ? studentSlotPath(assignment.classId, assignment.sessionId)
                : "/student/assignments",
            )
          }
          className="mb-3 text-ink-muted hover:text-ink"
        >
          {assignment.sessionId
            ? studentText("backToSlot")
            : studentText("backToAssignments")}
        </Button>
        <PageHeader
          eyebrow={
            <span className="text-brand-800">
              {studentText("student")} {assignment.className?.toUpperCase()}
            </span>
          }
          title={assignment.title}
          description={studentText("skillAreaMaximumScorePts", {
            skill: studentSkillName(assignment.skillAreaName),
            score: assignment.maxScore,
          })}
          meta={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={assignment.status || "Unknown"} />
              {assignment.sessionId && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      studentSlotPath(
                        assignment.classId,
                        assignment.sessionId!,
                      ),
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-purple-200 bg-purple-50 px-2.5 py-1 text-xs font-bold text-purple-800 hover:bg-purple-100 cursor-pointer transition"
                  title={studentText("openSlotResources")}
                >
                  <Calendar size={13} />
                  <span>
                    {assignment.sessionTitle ||
                      studentText("slotNumber", {
                        number: assignment.sessionId,
                      })}
                  </span>
                </button>
              )}
              {isPastDue ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700">
                  <Clock size={13} /> {studentText("pastDue2")}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-muted px-2.5 py-1 text-xs font-medium text-ink-muted">
                  <Calendar size={13} /> {studentText("due")}{" "}
                  {formatDateTime(assignment.deadline)}
                </span>
              )}
            </div>
          }
        />
      </div>

      {/* Main Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left Column: Instructions and Reference Attachments (2 Cols) */}
        <div className="lg:col-span-2 space-y-6">
          <section className="rounded-xl border border-line bg-white p-6 shadow-xs space-y-4">
            <div className="border-b border-line pb-3">
              <h2 className="text-base font-extrabold text-ink">
                {studentText("assignmentInstructions")}
              </h2>
            </div>
            <div className="prose prose-sm max-w-none text-ink-muted leading-relaxed whitespace-pre-line">
              {assignment.instructions ||
                studentText("noDetailedInstructionsProvidedByMentor")}
            </div>

            {/* Reference Materials / Attachments from Mentor */}
            <div className="pt-4 border-t border-line space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink-subtle flex items-center gap-2">
                <Paperclip size={14} />
                {studentText("mentorReferenceMaterials")}
                {(attachments.data || []).length})
              </h3>
              {attachments.loading ? (
                <p role="status" className="text-sm text-ink-muted">
                  {studentText("loadingReferenceFiles")}
                </p>
              ) : attachments.error ? (
                <ErrorState
                  error={attachments.error}
                  onRetry={attachments.reload}
                />
              ) : (attachments.data || []).length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {attachments.data?.map((item) => {
                    const badge = getFileExtensionBadge(item.fileName);
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-line bg-white shadow-2xs hover:border-brand-300 transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold uppercase shrink-0 ${badge.style}`}
                          >
                            {badge.label}
                          </span>
                          <span
                            className="text-xs font-semibold text-ink truncate"
                            title={item.fileName}
                          >
                            {item.fileName}
                          </span>
                        </div>
                        <div className="flex w-full justify-end items-center gap-1 shrink-0">
                          {canPreviewFile(item.fileName) && (
                            <Button
                              size="sm"
                              variant="light"
                              icon={Eye}
                              disabled={openingFile}
                              onClick={() => openAttachment(item)}
                              title={studentText("viewFileInANewTab")}
                              className="h-8 px-2 text-xs text-brand-700"
                            >
                              {studentText("viewFile")}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={Download}
                            disabled={openingFile}
                            aria-label={studentText("download", {
                              fileName: item.fileName,
                            })}
                            onClick={() => openAttachment(item, true)}
                            title={studentText("downloadFile")}
                            className="h-8 px-2 text-xs text-slate-600 hover:text-brand-700"
                          >
                            {studentText("download2")}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-ink-subtle italic">
                  {studentText("noReferenceFilesAttachedToThisAssignment")}
                </p>
              )}
            </div>
          </section>

          {/* Submission Guidelines & Policy Card */}
          <section className="rounded-xl border border-line bg-[#fbfcfd] p-5 text-xs text-ink-muted space-y-2">
            <h4 className="font-bold text-ink flex items-center gap-2">
              <AlertCircle size={15} className="text-brand-700" />
              {studentText("submissionGuidelines")}
            </h4>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                {studentText("maximumFileLimit")}{" "}
                <strong>
                  {assignment.maxSubmissionFiles || 3} {studentText("fileS")}
                </strong>{" "}
                {studentText("upTo10MbPerFile")}
              </li>
              <li>
                {studentText("resubmissionPolicy")}{" "}
                <strong>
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
                  <strong>{assignment.latePenaltyPercent}%</strong>{" "}
                  {studentText("penaltyWhenSubmittedAfterDeadline")}
                </li>
              )}
            </ul>
          </section>
        </div>

        {/* Right Column: Submission Status / Submission Action Card (1 Col) */}
        <div className="space-y-6">
          <section className="rounded-xl border border-line bg-white p-6 shadow-xs space-y-5">
            <div className="border-b border-line pb-3 flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h2 className="text-base font-extrabold text-ink">
                  {studentText("yourSubmission")}
                </h2>
                {current && (
                  <span className="inline-block text-[11px] font-bold text-brand-800 bg-brand-50 border border-brand-200/70 px-2 py-0.5 rounded-md">
                    {studentText("attemptOf", {
                      number: current.attemptNumber || 1,
                      total: maxAttempts,
                    })}
                  </span>
                )}
              </div>
              {current && <StatusBadge status={current.status || "Unknown"} />}
            </div>

            {/* State 1: Already Submitted */}
            {current ? (
              <div className="space-y-4">
                <div className="rounded-lg bg-surface-muted p-4 space-y-3 border border-line">
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span>{studentText("status")}</span>
                    <strong className="text-ink">{current.status}</strong>
                  </div>
                  {current.submittedAt && (
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>{studentText("submittedAt")}</span>
                      <strong className="text-ink">
                        {formatDateTime(current.submittedAt)}
                      </strong>
                    </div>
                  )}
                  {current.textResponse && (
                    <div className="pt-2 border-t border-line space-y-1">
                      <span className="text-[11px] font-bold text-ink-subtle uppercase">
                        {studentText("yourTextResponse")}
                      </span>
                      <p className="text-xs text-ink bg-white p-2.5 rounded border border-line whitespace-pre-wrap">
                        {current.textResponse}
                      </p>
                    </div>
                  )}
                </div>

                {/* Submitted Files List */}
                {current.files.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-ink-subtle uppercase tracking-wider block">
                      {studentText("uploadedFiles")}
                      {current.files.length})
                    </span>
                    <div className="grid gap-2">
                      {current.files.map((file) => {
                        const badge = getFileExtensionBadge(file.fileName);
                        return (
                          <div
                            key={file.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-2.5 bg-white text-xs shadow-2xs hover:border-brand-200"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[9px] font-extrabold uppercase shrink-0 ${badge.style}`}
                              >
                                {badge.label}
                              </span>
                              <span
                                className="truncate font-medium text-ink"
                                title={file.fileName}
                              >
                                {file.fileName}
                              </span>
                            </div>
                            <div className="flex w-full justify-end items-center gap-1 shrink-0">
                              {canPreviewFile(file.fileName) && (
                                <Button
                                  size="sm"
                                  variant="light"
                                  icon={Eye}
                                  disabled={openingFile}
                                  onClick={() => openSubmissionFile(file)}
                                  title={studentText("viewFileInANewTab")}
                                  className="h-7 px-2 text-[11px] text-brand-700"
                                >
                                  {studentText("viewFile")}
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                icon={Download}
                                disabled={openingFile}
                                onClick={() => openSubmissionFile(file, true)}
                                title={studentText("downloadFile")}
                                className="h-7 px-2 text-[11px] text-slate-600 hover:text-brand-700"
                              >
                                {studentText("download2")}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Returned Evaluation / Mentor Grade & Feedback */}
                {current.status === "Returned" && current.currentGrade && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-900 uppercase">
                        {studentText("evaluationResult")}
                      </span>
                      <strong className="text-base font-extrabold text-emerald-800">
                        {current.currentGrade.score} / {assignment.maxScore}{" "}
                        {studentText("pts")}
                      </strong>
                    </div>
                    <div className="pt-2 border-t border-emerald-200/60">
                      <span className="text-[11px] font-bold text-emerald-900">
                        {studentText("mentorFeedback")}
                      </span>
                      <p className="text-xs text-emerald-950 mt-1 italic leading-relaxed">
                        "{current.currentGrade.feedback}"
                      </p>
                    </div>
                    {current.currentGrade.changeReason && (
                      <p className="text-[11px] text-emerald-800 pt-1 border-t border-emerald-200/40">
                        {studentText("adjustmentNote")}{" "}
                        {current.currentGrade.changeReason}
                      </p>
                    )}
                    <div className="pt-2 border-t border-emerald-200/60 flex justify-end">
                      <Button
                        size="sm"
                        variant="light"
                        icon={Award}
                        onClick={() =>
                          navigate(`/student/grades/${assignment.id}`)
                        }
                        className="text-xs text-emerald-800 hover:text-emerald-950"
                      >
                        {studentText("detailedEvaluation")}
                      </Button>
                    </div>
                  </div>
                )}

                {/* Demo Re-run Helper Card when already submitted */}
                <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-brand-950 flex items-center gap-1.5">
                      <Sparkles size={14} className="text-brand-600" />
                      {studentText("demoControlsSubmissionActive")}
                    </span>
                    <span className="text-[10px] uppercase font-extrabold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                      {studentText("liveOnServer")}
                    </span>
                  </div>
                  <p className="text-brand-900/80 leading-relaxed text-[11px]">
                    {studentText("yourWorkIsRecordedOnTheServerAnd")}
                  </p>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={RotateCcw}
                    disabled={busy}
                    onClick={handleResetDemoSubmission}
                    className="w-full text-brand-700 border-brand-200 hover:bg-brand-100"
                  >
                    {busy
                      ? studentText("resetting")
                      : studentText("withdrawReloadSampleForDemo")}
                  </Button>
                </div>

                {/* Withdraw Submission Button (Guarded by Deadline) */}
                {canWithdraw && (
                  <div className="pt-2 border-t border-line">
                    <Button
                      variant="secondary"
                      icon={Trash2}
                      onClick={() => setWithdrawing(true)}
                      className="w-full text-red-600 hover:text-red-700 hover:border-red-300"
                    >
                      {studentText("withdrawSubmission")}
                    </Button>
                    <p className="text-[11px] text-ink-subtle text-center mt-2">
                      {studentText("youMayWithdrawYourWorkAndResubmitBefore")}
                    </p>
                  </div>
                )}
              </div>
            ) : canSubmit ? (
              /* State 2: Form to Upload & Submit */
              <div className="space-y-4">
                {/* Demo Presentation Bar */}
                <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/90 via-sky-50/50 to-white p-4 shadow-2xs space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-indigo-600 text-white shadow-2xs">
                          <Sparkles size={11} /> {studentText("demoPreset")}
                        </span>
                        <span className="text-xs font-bold text-slate-800">
                          {studentText("sampleSubmissionForMentorReview")}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {studentText("fillASampleEssayAndAttachADemo")}
                      </p>
                    </div>
                  </div>

                  {/* Action buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleFillDemo("pdf")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs cursor-pointer transition active:scale-95 disabled:opacity-50"
                      title={studentText("fillASampleEssayAndAttachAPdf")}
                    >
                      <Sparkles size={13} />
                      <span>{studentText("fillSampleAttachPdf")}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleFillDemo("docx")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-indigo-700 border border-indigo-200 hover:bg-indigo-50 shadow-2xs cursor-pointer transition active:scale-95 disabled:opacity-50"
                      title={studentText("fillASampleEssayAndAttachAWord")}
                    >
                      <FileText size={13} className="text-indigo-600" />
                      <span>{studentText("attachWordDocx")}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDownloadSampleFile("pdf")}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 cursor-pointer transition"
                      title={studentText("downloadASampleFileToTryDragAnd")}
                    >
                      <Download size={13} />
                      <span>{studentText("downloadSampleFile")}</span>
                    </button>

                    {(textResponse.trim() || files.length > 0) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleClearDraft}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-600 cursor-pointer ml-auto transition"
                        title={studentText("clearTheDraftToStartAgain")}
                      >
                        <RotateCcw size={12} />
                        <span>{studentText("clearDraft")}</span>
                      </button>
                    )}
                  </div>

                  {/* Status hint if draft loaded */}
                  {files.length > 0 && (
                    <div className="flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-200 p-2 text-xs text-emerald-800">
                      <CheckCircle2
                        size={14}
                        className="text-emerald-600 shrink-0"
                      />
                      <span>
                        {studentText("loadedDemoFile")}{" "}
                        <strong>{files[0].name}</strong>
                        {studentText("click")}{" "}
                        <strong>{studentText("submitAssignment")}</strong>{" "}
                        {studentText("belowToTestRealSubmission")}
                      </span>
                    </div>
                  )}
                </div>

                {/* Text Response Field */}
                <div>
                  <label
                    htmlFor="student-text-response"
                    className="block text-xs font-bold text-ink mb-1.5"
                  >
                    {studentText("writtenResponseOptional")}
                  </label>
                  <textarea
                    id="student-text-response"
                    rows={4}
                    disabled={busy}
                    value={textResponse}
                    onChange={(e) => setTextResponse(e.target.value)}
                    placeholder={studentText(
                      "typeYourAnswerOrAddCommentsForYour",
                    )}
                    className="w-full rounded-lg border border-line p-3 text-base md:text-sm text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
                  />
                </div>

                {/* Drag and Drop File Upload Area */}
                <div>
                  <label className="block text-xs font-bold text-ink mb-1.5">
                    {studentText("attachFiles")}
                    {files.length}/{assignment.maxSubmissionFiles || 3})
                  </label>
                  <label
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      addFiles(event.dataTransfer.files);
                    }}
                    className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-line hover:border-brand-400 rounded-xl bg-[#fafbfc] hover:bg-brand-50/30 transition cursor-pointer text-center"
                  >
                    <Upload size={22} className="text-brand-600 mb-2" />
                    <span className="text-xs font-bold text-brand-900">
                      {studentText("clickToBrowseOrDropFilesHere")}
                    </span>
                    <span className="text-[11px] text-ink-subtle mt-1">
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

                {/* Selected File Chips */}
                {files.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-[11px] font-bold text-ink-subtle uppercase block">
                      {studentText("readyToUpload")}
                    </span>
                    <div className="space-y-1.5">
                      {files.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg border border-line bg-surface-muted text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText
                              size={15}
                              className="text-brand-700 shrink-0"
                            />
                            <span className="truncate font-medium text-ink">
                              {file.name}
                            </span>
                            <span className="text-[10px] text-ink-subtle shrink-0">
                              ({Math.round(file.size / 1024)}{" "}
                              {studentText("kb")}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => removeFile(idx)}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-red-700 hover:text-red-800 cursor-pointer"
                            title={studentText("removeFile")}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Progress Bar during upload */}
                {busy && (
                  <div className="space-y-1.5 pt-2">
                    <div className="flex justify-between text-xs text-brand-900 font-bold">
                      <span>{studentText("uploadingSubmission")}</span>
                      <span>{progress}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-line overflow-hidden">
                      <div
                        className="h-full bg-brand-600 transition-all duration-200"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Submit Action Button */}
                <Button
                  icon={Send}
                  disabled={
                    busy || (!textResponse.trim() && files.length === 0)
                  }
                  onClick={handleOpenConfirm}
                  className="w-full"
                >
                  {busy
                    ? studentText("submitting", { progress: progress })
                    : studentText("submitAssignment")}
                </Button>
              </div>
            ) : (
              /* State 3: Closed or cannot submit */
              <InlineNotice
                tone="info"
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

      {/* Pre-Submission Review Dialog (Summary modal before upload) */}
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

      {/* Withdraw Confirmation Modal */}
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

      {/* Toast Feedback */}
      {notice && (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          <StudentNotice message={notice.text} />
        </Toast>
      )}
      {current?.status === "Returned" && (
        <SubmissionComments
          key={current.id}
          submissionId={current.id}
          onDirtyChange={setCommentDirty}
          onBusyChange={setCommentPosting}
        />
      )}
    </main>
  );
}
