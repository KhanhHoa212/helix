import React, { useState, useMemo } from "react";
import {
  CheckCircle2,
  XCircle,
  ArrowLeft,
  UserCheck,
  Search,
  Loader2,
} from "lucide-react";
import { Badge, Button, InlineNotice } from "@/components/ui";
import type { BulkImportValidationResult } from "../types";

interface ImportPreviewTableProps {
  validationResult: BulkImportValidationResult;
  fileName: string;
  onConfirm: () => void;
  onBack: () => void;
  isConfirming: boolean;
}

type FilterTab = "all" | "valid" | "invalid";

export function ImportPreviewTable({
  validationResult,
  fileName,
  onConfirm,
  onBack,
  isConfirming,
}: ImportPreviewTableProps) {
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [searchTerm, setSearchTerm] = useState("");

  const totalRows = validationResult.totalRows ?? 0;
  const validRowsCount =
    validationResult.validCount ?? validationResult.validRowsCount ?? 0;
  const errorRowsCount =
    validationResult.errorCount ?? validationResult.errorRowsCount ?? 0;
  const rows = validationResult.rows ?? [];

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      // Filter by tab
      if (activeTab === "valid" && !row.isValid) return false;
      if (activeTab === "invalid" && row.isValid) return false;

      // Filter by search term
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase().trim();
        const matchesName = row.fullName?.toLowerCase().includes(query);
        const matchesEmail = row.email?.toLowerCase().includes(query);
        const matchesPhone = row.phone?.toLowerCase().includes(query);
        return matchesName || matchesEmail || matchesPhone;
      }

      return true;
    });
  }, [rows, activeTab, searchTerm]);

  return (
    <div className="space-y-6">
      {/* File & Status Summary Card */}
      <div className="rounded-xl border border-line bg-surface p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-wider">
              File đã kiểm tra
            </p>
            <h3 className="text-base font-bold text-ink mt-0.5">{fileName}</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2 rounded-lg border border-line bg-slate-50 px-3 py-1.5 text-xs font-semibold">
              <span className="text-ink-muted">Tổng cộng:</span>
              <span className="font-bold text-ink">{totalRows}</span>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 size={14} className="text-emerald-600" />
              <span>Hợp lệ:</span>
              <span className="font-bold">{validRowsCount}</span>
            </div>
            {errorRowsCount > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800">
                <XCircle size={14} className="text-rose-600" />
                <span>Có lỗi:</span>
                <span className="font-bold">{errorRowsCount}</span>
              </div>
            )}
            <Button
              variant="primary"
              icon={isConfirming ? Loader2 : UserCheck}
              onClick={onConfirm}
              disabled={validRowsCount === 0 || isConfirming}
              className="ml-auto min-w-[190px]"
            >
              {isConfirming
                ? "Đang tạo tài khoản..."
                : `Tạo ${validRowsCount} tài khoản →`}
            </Button>
          </div>
        </div>

        {/* Warning or Success Notice */}
        <div className="mt-4">
          {errorRowsCount > 0 ? (
            <InlineNotice tone="warning" title="Phát hiện dòng có lỗi dữ liệu">
              Có <strong>{errorRowsCount} dòng</strong> không hợp lệ sẽ bị bỏ qua.
              Nếu tiếp tục, hệ thống sẽ chỉ tạo tài khoản cho{" "}
              <strong>{validRowsCount} học viên hợp lệ</strong>. Bạn cũng có thể quay lại sửa file và tải lên lại.
            </InlineNotice>
          ) : (
            <InlineNotice tone="success" title="Dữ liệu hoàn toàn hợp lệ">
              Tất cả <strong>{validRowsCount} học viên</strong> đều hợp lệ và sẵn sàng để tạo tài khoản.
            </InlineNotice>
          )}
        </div>
      </div>

      {/* Table Section */}
      <div className="rounded-xl border border-line bg-surface shadow-sm overflow-hidden">
        {/* Table Filters Header */}
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between bg-slate-50/50">
          {/* Tabs */}
          <div className="flex items-center gap-1 rounded-lg border border-line bg-surface p-1">
            <button
              type="button"
              onClick={() => setActiveTab("all")}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                activeTab === "all"
                  ? "bg-brand-700 text-white shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Tất cả ({totalRows})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("valid")}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                activeTab === "valid"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Hợp lệ ({validRowsCount})
            </button>
            {errorRowsCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab("invalid")}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  activeTab === "invalid"
                    ? "bg-rose-600 text-white shadow-sm"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Có lỗi ({errorRowsCount})
              </button>
            )}
          </div>

          {/* Search box */}
          <div className="relative sm:w-64">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="text"
              placeholder="Tìm theo tên, email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface py-1.5 pl-9 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
            />
          </div>
        </div>

        {/* Rows Table */}
        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-line bg-slate-100/90 backdrop-blur font-bold text-ink-muted uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 w-14">Dòng</th>
                <th className="px-4 py-3">Họ và tên</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Số điện thoại</th>
                <th className="px-4 py-3 w-28 text-center">Trạng thái</th>
                <th className="px-4 py-3">Chi tiết lỗi / Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                    Không có bản ghi nào phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className={`transition-colors hover:bg-slate-50/70 ${
                      !row.isValid ? "bg-rose-50/20" : ""
                    }`}
                  >
                    <td className="px-4 py-3 font-mono font-medium text-ink-muted">
                      #{row.rowNumber}
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">
                      {row.fullName || (
                        <span className="italic text-rose-500">(Thiếu tên)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">
                      {row.email || (
                        <span className="italic text-rose-500">(Thiếu email)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {row.phone || "—"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {row.isValid ? (
                        <Badge tone="success">Hợp lệ</Badge>
                      ) : (
                        <Badge tone="danger">Lỗi</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {row.isValid ? (
                        <span className="text-emerald-700 text-xs flex items-center gap-1">
                          <CheckCircle2 size={13} /> Sẵn sàng tạo tài khoản
                        </span>
                      ) : (
                        <div className="space-y-1">
                          {row.errors.map((err, i) => (
                            <div
                              key={i}
                              className="text-rose-700 font-medium text-xs flex items-start gap-1"
                            >
                              <XCircle size={13} className="shrink-0 mt-0.5" />
                              <span>{err.message}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between pt-2">
        <Button
          variant="secondary"
          icon={ArrowLeft}
          onClick={onBack}
          disabled={isConfirming}
        >
          Chọn file khác
        </Button>

        <div className="flex items-center gap-3">
          <Button
            variant="primary"
            icon={isConfirming ? Loader2 : UserCheck}
            onClick={onConfirm}
            disabled={validRowsCount === 0 || isConfirming}
            className="min-w-[210px]"
          >
            {isConfirming
              ? "Đang tạo tài khoản..."
              : `Tạo ${validRowsCount} tài khoản học viên →`}
          </Button>
        </div>
      </div>
    </div>
  );
}
