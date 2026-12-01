import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldAlert,
  Sparkles,
  User,
  UserPlus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { USER_ROLES, type UserRole } from "../types";
import { phoneSchema } from "../utils/phoneValidation";
import { RoleSelectDropdown } from "./RoleSelectDropdown";

export interface CreateUserFormData {
  fullName: string;
  email: string;
  provisionMethod: "invite" | "manual";
  password?: string;
  role: UserRole;
  phone?: string | null;
}

interface FormValues {
  fullName: string;
  email: string;
  password?: string;
  role: UserRole;
  phone?: string | null;
}

interface UserFormModalProps {
  isOpen: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (data: CreateUserFormData) => void;
}

export function UserFormModal({
  isOpen,
  isSubmitting,
  onClose,
  onSubmit,
}: UserFormModalProps) {
  const { t } = useTranslation("admin");
  const [provisionMethod, setProvisionMethod] = useState<"invite" | "manual">(
    "invite",
  );
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hasGeneratedPassword, setHasGeneratedPassword] = useState(false);

  const createUserSchema = useMemo(
    () =>
      z.object({
        fullName: z
          .string()
          .trim()
          .min(1, t("userModal.validation.fullNameRequired"))
          .max(150, t("userModal.validation.fullNameMax")),
        email: z
          .string()
          .trim()
          .min(1, t("userModal.validation.emailRequired"))
          .email(t("userModal.validation.emailFormat"))
          .max(150, t("userModal.validation.emailMax")),
        password: z.string().optional(),
        role: z.enum(USER_ROLES as [UserRole, ...UserRole[]], {
          message: t("userModal.validation.roleInvalid"),
        }),
        phone: phoneSchema,
      }),
    [t],
  );

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    control,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      fullName: "",
      email: "",
      password: "",
      role: "Student",
      phone: "",
    },
  });

  const currentRole = useWatch({ control, name: "role" }) || "Student";

  if (!isOpen) return null;

  const handleClose = () => {
    reset();
    setProvisionMethod("invite");
    setShowPassword(false);
    setCopied(false);
    setHasGeneratedPassword(false);
    onClose();
  };

  const switchProvisionMethod = (method: "invite" | "manual") => {
    setProvisionMethod(method);
    if (method === "invite") {
      clearErrors("password");
    }
  };

  const submit = (data: FormValues) => {
    if (provisionMethod === "manual") {
      const pwd = data.password?.trim();
      if (!pwd) {
        setError("password", {
          message: t("userModal.validation.passwordRequired"),
        });
        return;
      }
      if (pwd.length < 8) {
        setError("password", {
          message: t("userModal.validation.passwordMin"),
        });
        return;
      }
      if (pwd.length > 100) {
        setError("password", {
          message: t("userModal.validation.passwordMax"),
        });
        return;
      }
    }
    onSubmit({
      ...data,
      provisionMethod,
      password: provisionMethod === "manual" ? data.password : undefined,
    });
  };

  const generateRandomPassword = () => {
    const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const lower = "abcdefghijkmnopqrstuvwxyz";
    const numbers = "23456789";
    const symbols = "@#$!%*?&";
    const all = upper + lower + numbers + symbols;
    const randomIndex = (max: number) => {
      const limit = Math.floor(0xffffffff / max) * max;
      const value = new Uint32Array(1);
      do {
        crypto.getRandomValues(value);
      } while (value[0] >= limit);
      return value[0] % max;
    };
    const pick = (source: string) => source[randomIndex(source.length)];

    let pwd = pick(upper) + pick(lower) + pick(numbers) + pick(symbols);
    while (pwd.length < 12) pwd += pick(all);

    const chars = pwd.split("");
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomIndex(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }

    setValue("password", chars.join(""), { shouldValidate: true });
    setHasGeneratedPassword(true);
    setShowPassword(true);
  };

  const handleCopyPassword = async () => {
    const currentPwd = getValues("password");
    if (!currentPwd) return;
    await navigator.clipboard.writeText(currentPwd);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-150">
      <div className="relative bg-white rounded-2xl sm:rounded-3xl w-full max-w-xl shadow-2xl border border-slate-100 flex flex-col max-h-[min(94vh,740px)] overflow-hidden my-auto animate-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-100 shrink-0">
              <UserPlus className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight leading-tight">
                {t("userModal.createTitle")}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t("userModal.createDesc")}
              </p>
            </div>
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

        {/* Form Body - Vertical Layout */}
        <form
          id="create-user-form"
          onSubmit={handleSubmit(submit)}
          className="flex-1 overflow-y-auto no-scrollbar px-5 sm:px-6 py-4 space-y-3.5 overscroll-contain"
          noValidate
        >
          {/* Activation Method (Horizontal 2-choice toggle) */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
              {t("userModal.activationMethod")}{" "}
              <span className="text-red-500">*</span>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => switchProvisionMethod("invite")}
                className={`flex items-center justify-center gap-2 h-11 px-3 rounded-xl border text-xs font-semibold transition-all ${
                  provisionMethod === "invite"
                    ? "border-brand-600 bg-brand-50/70 text-brand-800 shadow-2xs"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50/50"
                }`}
              >
                <Mail
                  className={`w-4 h-4 ${provisionMethod === "invite" ? "text-brand-600" : "text-slate-400"}`}
                />
                <span>{t("userModal.emailInvite")}</span>
              </button>

              <button
                type="button"
                onClick={() => switchProvisionMethod("manual")}
                className={`flex items-center justify-center gap-2 h-11 px-3 rounded-xl border text-xs font-semibold transition-all ${
                  provisionMethod === "manual"
                    ? "border-brand-600 bg-brand-50/70 text-brand-800 shadow-2xs"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50/50"
                }`}
              >
                <KeyRound
                  className={`w-4 h-4 ${provisionMethod === "manual" ? "text-brand-600" : "text-slate-400"}`}
                />
                <span>{t("userModal.manualPassword")}</span>
              </button>
            </div>
          </div>

          {/* Full Name (Vertical, Full-Width) */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {t("userModal.fullName")} <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                className="w-full pl-10 pr-3.5 h-11 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/15 transition shadow-2xs"
                placeholder={t("userModal.fullNamePlaceholder")}
                autoFocus
                {...register("fullName")}
              />
            </div>
            {errors.fullName?.message && (
              <p className="text-xs text-red-600 font-medium">
                {errors.fullName.message}
              </p>
            )}
          </div>

          {/* Email Address (Vertical, Full-Width) */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {t("userModal.email")} <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                className="w-full pl-10 pr-3.5 h-11 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/15 transition shadow-2xs"
                type="email"
                placeholder={t("userModal.emailPlaceholder")}
                autoComplete="off"
                {...register("email")}
              />
            </div>
            {errors.email?.message && (
              <p className="text-xs text-red-600 font-medium">
                {errors.email.message}
              </p>
            )}
          </div>

          {/* Role (Vertical, Full-Width) */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {t("userModal.role")} <span className="text-red-500">*</span>
            </label>
            <RoleSelectDropdown
              value={currentRole}
              onChange={(role) =>
                setValue("role", role, { shouldValidate: true })
              }
              error={errors.role?.message}
            />
            {errors.role?.message && (
              <p className="text-xs text-red-600 font-medium">
                {errors.role.message}
              </p>
            )}
          </div>

          {/* Phone Number (Vertical, Full-Width) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                {t("userModal.phone")}
              </label>
              <span className="text-[11px] text-slate-400">
                {t("userModal.optional")}
              </span>
            </div>
            <div className="relative">
              <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                className="w-full pl-10 pr-3.5 h-11 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/15 transition shadow-2xs"
                placeholder={t("userModal.phonePlaceholder")}
                autoComplete="off"
                {...register("phone")}
              />
            </div>
            {errors.phone?.message && (
              <p className="text-xs text-red-600 font-medium">
                {errors.phone.message}
              </p>
            )}
          </div>

          {/* Manual Password Field (Vertical, only when manual chosen) */}
          {provisionMethod === "manual" && (
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between flex-wrap gap-1">
                  <label className="text-xs font-bold text-slate-800">
                    {t("userModal.initialPassword")}{" "}
                    <span className="text-red-500">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    {hasGeneratedPassword && (
                      <button
                        type="button"
                        onClick={handleCopyPassword}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:border-slate-300 px-2 py-1 rounded-lg shadow-2xs transition"
                        title={t("userModal.copy")}
                      >
                        {copied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-500" />
                        )}
                        <span>
                          {copied ? t("userModal.copied") : t("userModal.copy")}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={generateRandomPassword}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:text-brand-800 bg-brand-50 hover:bg-brand-100 border border-brand-200/80 px-2.5 py-1 rounded-lg shadow-2xs transition"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-brand-600" />
                      <span>{t("userModal.autoGenerate")}</span>
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  <input
                    className="w-full pl-10 pr-10 h-11 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/15 transition font-mono shadow-2xs"
                    type={showPassword ? "text" : "password"}
                    placeholder={t("userModal.passwordPlaceholder")}
                    autoComplete="new-password"
                    {...register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none"
                    title={
                      showPassword
                        ? t("userModal.hidePassword")
                        : t("userModal.showPassword")
                    }
                    aria-label={
                      showPassword
                        ? t("userModal.hidePassword")
                        : t("userModal.showPassword")
                    }
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {errors.password?.message && (
                  <p className="text-xs text-red-600 font-medium">
                    {errors.password.message}
                  </p>
                )}
              </div>

              <div className="flex items-start gap-2 text-slate-600 bg-white border border-slate-200 p-2.5 rounded-xl text-[11px] leading-relaxed">
                <ShieldAlert className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                <span>{t("userModal.passwordSecurityHint")}</span>
              </div>
            </div>
          )}
        </form>

        {/* Modal Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${provisionMethod === "invite" ? "bg-sky-500" : "bg-emerald-500"}`}
            />
            <span className="leading-normal">
              {provisionMethod === "invite"
                ? t("userModal.inviteFooterHint")
                : t("userModal.manualFooterHint")}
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
              type="button"
              variant="primary"
              onClick={handleSubmit(submit)}
              disabled={isSubmitting}
              className="h-10 min-h-10 rounded-xl px-4 text-xs font-bold shadow-sm whitespace-nowrap shrink-0"
            >
              {isSubmitting
                ? t("userModal.creating")
                : provisionMethod === "invite"
                  ? t("userModal.createAndQueue")
                  : t("userModal.createAccount")}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
export default UserFormModal;
