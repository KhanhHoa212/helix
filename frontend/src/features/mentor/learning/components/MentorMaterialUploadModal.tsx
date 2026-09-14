import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, UploadCloud, X } from "lucide-react";
import { Button, Input } from "@/components/ui";
import {
  getMaterialFileError,
  MATERIAL_FILE_ACCEPT,
} from "@/features/mentor/learning/attachmentPolicy";
import type {
  AssignmentOptions,
  MaterialFileType,
  MaterialLevel,
} from "@/features/mentor/learning/types";

interface MentorMaterialUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultClassId: number;
  options?: AssignmentOptions;
  isOptionsLoading?: boolean;
  isOptionsError?: boolean;
  isSubmitting: boolean;
  onSubmit: (formData: FormData) => void;
}

export function MentorMaterialUploadModal({
  isOpen,
  onClose,
  defaultClassId,
  options,
  isOptionsLoading,
  isOptionsError,
  isSubmitting,
  onSubmit,
}: MentorMaterialUploadModalProps) {
  const [classId, setClassId] = useState(defaultClassId);
  const [skillAreaId, setSkillAreaId] = useState(0);
  const [title, setTitle] = useState("");
  const [level, setLevel] = useState<MaterialLevel>("All");
  const [source, setSource] = useState<"file" | "link">("file");
  const [file, setFile] = useState<File | null>(null);
  const [externalUrl, setExternalUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fileKey, setFileKey] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setClassId(defaultClassId);
      setTitle("");
      setLevel("All");
      setSource("file");
      setFile(null);
      setExternalUrl("");
      setError(null);
      setFileKey((prev) => prev + 1);
      if (options?.skillAreas.length) {
        setSkillAreaId(options.skillAreas[0].id);
      }
    }
  }, [isOpen, defaultClassId, options]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!classId) return setError("Vui lòng chọn lớp liên quan.");
    if (!skillAreaId) return setError("Vui lòng chọn kỹ năng của tài liệu.");
    if (!title.trim()) return setError("Vui lòng nhập tên tài liệu.");

    if (source === "file") {
      if (!file) return setError("Vui lòng chọn file PDF, DOCX hoặc MP4.");
      const fileError = getMaterialFileError(file);
      if (fileError) return setError(fileError);
    }

    if (source === "link") {
      if (!externalUrl.trim()) return setError("Vui lòng nhập liên kết tài liệu.");
      if (!/^https:\/\//i.test(externalUrl.trim())) {
        return setError("Liên kết tài liệu phải bắt đầu bằng https://.");
      }
    }

    const form = new FormData();
    form.append("classId", String(classId));
    form.append("title", title.trim());
    form.append("skillAreaId", String(skillAreaId));
    form.append("level", String(level));

    if (source === "link") {
      form.append("fileType", "Link");
      form.append("externalUrl", externalUrl.trim());
    } else {
      const extension = file!.name.split(".").pop()?.toLowerCase();
      const fileType: MaterialFileType =
        extension === "pdf" ? "Pdf" : extension === "docx" ? "Docx" : "Video";
      form.append("fileType", fileType);
      form.append("file", file!);
    }

    onSubmit(form);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-material-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs transition-opacity animate-in fade-in"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0"
        aria-hidden="true"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
      />

      {/* Modal Card */}
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6 animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <UploadCloud className="h-5 w-5" />
            </div>
            <div>
              <h3 id="upload-material-modal-title" className="text-base font-black text-slate-900">
                Tải tài liệu
              </h3>
              <p className="text-xs text-slate-500">
                Tài liệu chỉ thuộc thư viện của bạn và có thể dùng lại cho các buổi bạn dạy.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3.5">
          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Class Select */}
            <div className="space-y-1">
              <label htmlFor="mat-class" className="block text-xs font-bold text-slate-700">
                Lớp liên quan <span className="text-emerald-600">*</span>
              </label>
              <select
                id="mat-class"
                value={classId || ""}
                onChange={(e) => setClassId(Number(e.target.value))}
                disabled={isSubmitting || isOptionsLoading}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:bg-slate-50"
              >
                <option value="">— Chọn lớp học —</option>
                {(options?.classes ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Skill Area Select */}
            <div className="space-y-1">
              <label htmlFor="mat-skill" className="block text-xs font-bold text-slate-700">
                Kỹ năng <span className="text-emerald-600">*</span>
              </label>
              <select
                id="mat-skill"
                value={skillAreaId || ""}
                onChange={(e) => setSkillAreaId(Number(e.target.value))}
                disabled={isSubmitting || isOptionsLoading}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:bg-slate-50"
              >
                <option value="">— Chọn kỹ năng —</option>
                {(options?.skillAreas ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Title input */}
          <Input
            label="Tên tài liệu *"
            maxLength={255}
            disabled={isSubmitting}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ví dụ: Tài liệu ngữ pháp Unit 3"
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Level select */}
            <div className="space-y-1">
              <label htmlFor="mat-level" className="block text-xs font-bold text-slate-700">
                Trình độ
              </label>
              <select
                id="mat-level"
                value={level}
                onChange={(e) => setLevel(e.target.value as MaterialLevel)}
                disabled={isSubmitting}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:bg-slate-50"
              >
                <option value="Beginner">Beginner (Cơ bản)</option>
                <option value="Elementary">Elementary (Sơ cấp)</option>
                <option value="Intermediate">Intermediate (Trung cấp)</option>
                <option value="All">Tất cả trình độ</option>
              </select>
            </div>

            {/* Source select */}
            <div className="space-y-1">
              <label htmlFor="mat-source" className="block text-xs font-bold text-slate-700">
                Hình thức tải lên
              </label>
              <select
                id="mat-source"
                value={source}
                onChange={(e) => setSource(e.target.value as "file" | "link")}
                disabled={isSubmitting}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:bg-slate-50"
              >
                <option value="file">Tệp tin (PDF, DOCX, MP4)</option>
                <option value="link">Liên kết ngoài</option>
              </select>
            </div>
          </div>

          {/* File or Link input */}
          {source === "file" ? (
            <div className="space-y-1">
              <label htmlFor="mat-file" className="block text-xs font-bold text-slate-700">
                Chọn file từ thiết bị (PDF, DOCX, MP4) <span className="text-emerald-600">*</span>
              </label>
              <input
                key={fileKey}
                id="mat-file"
                type="file"
                accept={MATERIAL_FILE_ACCEPT}
                disabled={isSubmitting}
                onChange={(e) => {
                  const selectedFile = e.target.files?.[0] ?? null;
                  setFile(selectedFile);
                  setError(selectedFile ? getMaterialFileError(selectedFile) : null);
                }}
                className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:text-xs file:font-bold file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer"
              />
            </div>
          ) : (
            <Input
              label="Đường dẫn tài liệu *"
              type="url"
              placeholder="https://drive.google.com/..."
              disabled={isSubmitting}
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
            />
          )}

          {/* Footer buttons */}
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmitting}
              onClick={onClose}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              isLoading={isSubmitting}
              leadingIcon={<UploadCloud className="h-4 w-4" />}
            >
              Tải tài liệu
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
