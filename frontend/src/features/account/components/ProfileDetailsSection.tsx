import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Camera, Info, Lock, Mail, Phone, Trash2, User } from "lucide-react";
import { Button, ConfirmDialog, Field } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import { accountApi, accountKeys } from "@/features/account/api/accountApi";
import { AVATAR_ACCEPT, type AccountProfile } from "@/features/account/types";
import {
  AvatarPrepareFailure,
  prepareAvatar,
} from "@/features/account/utils/prepareAvatar";
import { normalizeApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { useTranslation } from "@/shared/i18n";
import { toast } from "@/shared/utils/toast";

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}

function errorText(error: unknown): string {
  return getErrorMessage(normalizeApiError(error));
}

export function ProfileDetailsSection({
  profile,
}: {
  profile: AccountProfile;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { updateUserProfile } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [formError, setFormError] = useState("");
  const [avatarError, setAvatarError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [brokenAvatar, setBrokenAvatar] = useState<string | null>(null);

  const adoptProfile = (next: AccountProfile) => {
    queryClient.setQueryData(accountKeys.me(next.id), next);
    updateUserProfile({ fullName: next.fullName, avatarUrl: next.avatarUrl });
  };

  const saveDetails = useMutation({
    mutationFn: () =>
      accountApi.updateMe({
        fullName: profile.canEditFullName ? fullName.trim() : undefined,
        phone: phone.trim() || null,
      }),
    onSuccess: (next) => {
      adoptProfile(next);
      setFullName(next.fullName);
      setPhone(next.phone ?? "");
      setFormError("");
      toast.success(t("account:personal.saved"));
    },
    onError: (error) => setFormError(errorText(error)),
  });

  const uploadAvatar = useMutation({
    mutationFn: async (file: File) => {
      const prepared = await prepareAvatar(file);
      return accountApi.uploadAvatar(prepared.blob, prepared.fileName);
    },
    onSuccess: (next) => {
      adoptProfile(next);
      setAvatarError("");
      toast.success(t("account:avatar.uploaded"));
    },
    onError: (error) =>
      setAvatarError(
        error instanceof AvatarPrepareFailure
          ? t(`account:avatar.${error.reason}`)
          : errorText(error),
      ),
  });

  const removeAvatar = useMutation({
    mutationFn: () => accountApi.removeAvatar(),
    onSuccess: (next) => {
      adoptProfile(next);
      setConfirmRemove(false);
      setAvatarError("");
      toast.success(t("account:avatar.removed"));
    },
    onError: (error) => {
      setConfirmRemove(false);
      setAvatarError(errorText(error));
    },
  });

  const dirty =
    (profile.canEditFullName && fullName.trim() !== profile.fullName) ||
    phone.trim() !== (profile.phone ?? "");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (profile.canEditFullName && !fullName.trim()) {
      setFormError(t("account:personal.fullNameRequired"));
      return;
    }
    saveDetails.mutate();
  };

  const showImage =
    Boolean(profile.avatarUrl) && brokenAvatar !== profile.avatarUrl;
  const avatarBusy = uploadAvatar.isPending || removeAvatar.isPending;

  return (
    <section className="rounded-2xl border border-line bg-white p-6 shadow-xs sm:p-7">
      <div className="border-b border-line pb-4">
        <h2 className="m-0 text-base font-bold text-ink sm:text-lg">
          {t("account:personal.title")}
        </h2>
        <p className="mb-0 mt-1 text-xs text-ink-muted">
          {t("account:personal.description")}
        </p>
      </div>

      {/* Balanced 2-Column Layout: Left (Prominent Avatar Card) | Right (Form Fields) */}
      <div className="mt-6 grid gap-8 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* Left Column: Avatar Panel with substantial presence */}
        <div className="flex flex-col items-center justify-center rounded-xl border border-line bg-surface-2/70 p-6 text-center">
          {/* Large, prominent avatar */}
          <div className="relative grid h-32 w-32 place-items-center overflow-hidden rounded-full bg-brand-50 text-4xl font-bold text-brand-700 ring-4 ring-white shadow-sm sm:h-36 sm:w-36">
            <span aria-hidden={showImage}>{initialsOf(profile.fullName)}</span>
            {showImage ? (
              <img
                src={profile.avatarUrl ?? undefined}
                alt={t("account:avatar.alt", { name: profile.fullName })}
                className="absolute inset-0 h-full w-full object-cover"
                onError={() => setBrokenAvatar(profile.avatarUrl)}
              />
            ) : null}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept={AVATAR_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) uploadAvatar.mutate(file);
            }}
          />

          {/* Action buttons */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Button
              size="sm"
              variant="outline"
              icon={Camera}
              isLoading={uploadAvatar.isPending}
              disabled={avatarBusy}
              onClick={() => fileInputRef.current?.click()}
            >
              {profile.avatarUrl
                ? t("account:avatar.change")
                : t("account:avatar.upload")}
            </Button>
            {profile.avatarUrl ? (
              <Button
                size="sm"
                variant="ghost"
                icon={Trash2}
                disabled={avatarBusy}
                onClick={() => setConfirmRemove(true)}
              >
                {t("account:avatar.remove")}
              </Button>
            ) : null}
          </div>

          {/* Format and Source Hints */}
          <p className="mb-0 mt-3 max-w-[240px] text-[11px] leading-relaxed text-ink-subtle">
            {profile.avatarUrl && !profile.hasUploadedAvatar
              ? t("account:avatar.googleSource")
              : t("account:avatar.hint")}
          </p>

          {avatarError ? (
            <p
              className="mb-0 mt-2 text-xs leading-normal text-[var(--red-700)]"
              role="alert"
            >
              {avatarError}
            </p>
          ) : null}
        </div>

        {/* Right Column: Personal Details Form */}
        <form
          className="flex flex-col justify-between gap-6"
          onSubmit={submit}
          noValidate
        >
          <div className="grid gap-5 sm:grid-cols-2">
            {/* Full Name Field */}
            <Field
              label={
                <span className="inline-flex items-center gap-1.5">
                  <User size={14} className="text-slate-400" />
                  {t("account:personal.fullName")}
                </span>
              }
              required={profile.canEditFullName}
            >
              <input
                value={fullName}
                maxLength={150}
                autoComplete="name"
                disabled={!profile.canEditFullName || saveDetails.isPending}
                onChange={(event) => setFullName(event.target.value)}
              />
              {!profile.canEditFullName ? (
                <div className="mt-1 flex items-start gap-1.5 text-xs text-amber-700">
                  <Info size={13} className="mt-0.5 shrink-0" />
                  <span>{t("account:personal.fullNameLocked")}</span>
                </div>
              ) : null}
            </Field>

            {/* Email Field */}
            <Field
              label={
                <span className="inline-flex items-center gap-1.5">
                  <Mail size={14} className="text-slate-400" />
                  {t("account:personal.email")}
                </span>
              }
            >
              <div className="relative flex items-center">
                <input
                  value={profile.email}
                  disabled
                  readOnly
                  className="pr-8"
                />
                <Lock
                  size={14}
                  className="pointer-events-none absolute right-3 text-slate-400"
                  aria-hidden="true"
                />
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-xs text-ink-subtle">
                <span>{t("account:personal.emailLocked")}</span>
              </div>
            </Field>

            {/* Phone Field */}
            <Field
              label={
                <span className="inline-flex items-center gap-1.5">
                  <Phone size={14} className="text-slate-400" />
                  {t("account:personal.phone")}
                </span>
              }
            >
              <input
                type="tel"
                value={phone}
                maxLength={20}
                autoComplete="tel"
                placeholder={t("account:personal.phonePlaceholder")}
                disabled={saveDetails.isPending}
                onChange={(event) => setPhone(event.target.value)}
              />
            </Field>

            {/* Role Field */}
            <Field label={t("account:personal.role")}>
              <input
                value={t(`account:roles.${profile.role}`)}
                disabled
                readOnly
              />
            </Field>
          </div>

          {formError ? (
            <p className="m-0 text-xs text-[var(--red-700)]" role="alert">
              {formError}
            </p>
          ) : null}

          <div className="flex items-center justify-end border-t border-line pt-4">
            <Button
              type="submit"
              isLoading={saveDetails.isPending}
              disabled={!dirty}
            >
              {t("account:personal.save")}
            </Button>
          </div>
        </form>
      </div>

      <ConfirmDialog
        isOpen={confirmRemove}
        title={t("account:avatar.removeConfirmTitle")}
        description={
          profile.hasUploadedAvatar
            ? t("account:avatar.removeConfirm")
            : t("account:avatar.removeConfirmGoogle")
        }
        confirmLabel={t("account:avatar.remove")}
        isPending={removeAvatar.isPending}
        onConfirm={() => removeAvatar.mutate()}
        onClose={() => setConfirmRemove(false)}
      />
    </section>
  );
}
