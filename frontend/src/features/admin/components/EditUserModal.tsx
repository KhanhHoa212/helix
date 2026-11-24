import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Calendar, Mail, ShieldAlert, X } from "lucide-react";
import { Button } from "@/components/ui";
import { formatDate } from "@/shared/utils/date";
import { useTranslation } from "@/shared/i18n";
import {
  USER_ROLES,
  USER_STATUSES,
  type UserDto,
  type UserRole,
  type UserStatus,
} from "../types";
import { phoneSchema } from "../utils/phoneValidation";
import { RoleSelectDropdown } from "./RoleSelectDropdown";
import { StatusSelectDropdown } from "./StatusSelectDropdown";

export interface UpdateUserFormData {
  fullName: string;
  phone?: string | null;
  role: UserRole;
  status: UserStatus;
}

interface EditUserModalProps {
  isOpen: boolean;
  isSubmitting: boolean;
  user: UserDto | null;
  isSelf: boolean;
  onClose: () => void;
  onSubmit: (data: UpdateUserFormData) => void;
}

export function EditUserModal({
  isOpen,
  isSubmitting,
  user,
  isSelf,
  onClose,
  onSubmit,
}: EditUserModalProps) {
  const { t } = useTranslation("admin");

  const updateUserSchema = useMemo(
    () =>
      z.object({
        fullName: z
          .string()
          .trim()
          .min(1, t("userModal.validation.fullNameRequired"))
          .max(150, t("userModal.validation.fullNameMax")),
        phone: phoneSchema,
        role: z.enum(USER_ROLES as [UserRole, ...UserRole[]], {
          message: t("userModal.validation.roleInvalid"),
        }),
        status: z.enum(USER_STATUSES as [UserStatus, ...UserStatus[]], {
          message: t("userModal.validation.statusInvalid"),
        }),
      }),
    [t],
  );

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    control,
    formState: { errors },
  } = useForm<UpdateUserFormData>({
    resolver: zodResolver(updateUserSchema),
  });

  const currentRole =
    useWatch({ control, name: "role" }) || (user?.role ?? "Student");
  const currentStatus =
    useWatch({ control, name: "status" }) || (user?.status ?? "Active");

  useEffect(() => {
    if (user) {
      reset({
        fullName: user.fullName,
        phone: user.phone || "",
        role: user.role,
        status: user.status,
      });
    }
  }, [user, reset]);

  if (!isOpen || !user) return null;

  const handleClose = () => {
    reset();
    onClose();
  };

  const submit = (data: UpdateUserFormData) => {
    onSubmit(data);
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-150">
      <div className="relative bg-white rounded-2xl sm:rounded-3xl w-full max-w-xl shadow-2xl border border-slate-100 flex flex-col max-h-[min(94vh,720px)] overflow-hidden my-auto animate-in zoom-in-95 duration-150">
        {/* Fixed Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight leading-tight">
              {t("userModal.editTitle")}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t("userModal.editDesc", { id: user.id })}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
            aria-label={t("userModal.cancel")}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form Body without the gray scrollbar */}
        <form
          id="edit-user-form"
          onSubmit={handleSubmit(submit)}
          className="flex-1 overflow-y-auto no-scrollbar px-5 sm:px-6 py-4 space-y-3.5 overscroll-contain"
          noValidate
        >
          {/* Self Account Alert Notice */}
          {isSelf && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p>
                <strong>{t("userModal.selfEditWarningTitle")}</strong>{" "}
                {t("userModal.selfEditWarningBody")}
              </p>
            </div>
          )}

          {/* Readonly Email Indicator */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {t("userModal.email")}
            </label>
            <div className="flex items-center gap-2 px-3.5 h-11 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-600">
              <Mail className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="truncate font-medium">{user.email}</span>
            </div>
          </div>

          {/* Full Name */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {t("userModal.fullName")} <span className="text-red-500">*</span>
            </label>
            <input
              className="w-full px-3.5 h-11 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/15 transition shadow-2xs"
              placeholder={t("userModal.fullNamePlaceholder")}
              autoFocus
              {...register("fullName")}
            />
            {errors.fullName?.message && (
              <p className="text-xs text-red-600 font-medium">
                {errors.fullName.message}
              </p>
            )}
          </div>

          {/* Phone Number */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                {t("userModal.phone")}
              </label>
              <span className="text-[11px] text-slate-400">
                {t("userModal.optional")}
              </span>
            </div>
            <input
              className="w-full px-3.5 h-11 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/15 transition shadow-2xs"
              placeholder={`+84 90xxxxxxx (${t("userModal.optional").toLowerCase()})`}
              autoComplete="off"
              {...register("phone")}
            />
            {errors.phone?.message && (
              <p className="text-xs text-red-600 font-medium">
                {errors.phone.message}
              </p>
            )}
          </div>

          {/* Role Select */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {t("userModal.role")} <span className="text-red-500">*</span>
            </label>
            <RoleSelectDropdown
              value={currentRole}
              onChange={(role) =>
                setValue("role", role, { shouldValidate: true })
              }
              disabled={isSelf}
              error={errors.role?.message}
            />
            {errors.role?.message && (
              <p className="text-xs text-red-600 font-medium mt-1">
                {errors.role.message}
              </p>
            )}
          </div>

          {/* Status Select */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {t("userModal.status")} <span className="text-red-500">*</span>
            </label>
            <StatusSelectDropdown
              value={currentStatus}
              onChange={(status) =>
                setValue("status", status, { shouldValidate: true })
              }
              disabled={isSelf}
              error={errors.status?.message}
            />
            {errors.status?.message && (
              <p className="text-xs text-red-600 font-medium mt-1">
                {errors.status.message}
              </p>
            )}
          </div>
        </form>

        {/* Fixed Modal Footer - Always visible, never cut off! */}
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Calendar className="w-3.5 h-3.5" />
            <span>
              {t("userModal.joinedDate", { date: formatDate(user.createdAt) })}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleClose}
              className="h-10 px-3.5 text-xs font-semibold rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition shadow-2xs whitespace-nowrap shrink-0"
            >
              {t("userModal.cancel")}
            </button>
            <Button
              type="submit"
              form="edit-user-form"
              variant="primary"
              disabled={isSubmitting}
              className="h-10 min-h-10 rounded-xl px-4 text-xs font-bold shadow-sm whitespace-nowrap shrink-0"
            >
              {isSubmitting
                ? t("userModal.saving")
                : t("userModal.saveChanges")}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default EditUserModal;
