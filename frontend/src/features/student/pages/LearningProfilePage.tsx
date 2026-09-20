import { useState } from "react";
import { Award, Calendar, Laptop, Save, Sparkles, Target } from "lucide-react";
import { Button, Field, PageHeader, Toast } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { learningProfilesApi } from "@/features/student/api/learningProfilesApi";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import type {
  LearningProfile,
  LearningProfileInput,
} from "@/features/student/types";
import type {
  LearningLevelOption,
  LookupOption,
  ScheduleOption,
} from "@/features/lookups/types";
import type { FeedbackMessage } from "@/shared/types/api";

interface LearningProfileForm {
  preferredSchedule: string;
  learningGoals: string;
  selfAssessedLevel: string;
  targetSkills: string;
  deviceAvailability: string;
}
const blank: LearningProfileForm = {
  preferredSchedule: "",
  learningGoals: "",
  selfAssessedLevel: "",
  targetSkills: "",
  deviceAvailability: "",
};
const optionValue = (
  item: LookupOption | LearningLevelOption | ScheduleOption,
) => item.value;
const parseSelection = (value?: string | null): string => {
  if (!value) return "";
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) && parsed.length ? String(parsed[0]) : "";
  } catch {
    return String(value);
  }
};
const normalizeProfile = (
  value: LearningProfile | null,
): LearningProfileForm =>
  value
    ? {
        preferredSchedule: parseSelection(value.preferredSchedule),
        learningGoals: value.learningGoals || "",
        selfAssessedLevel: value.selfAssessedLevel || "",
        targetSkills: parseSelection(value.targetSkills),
        deviceAvailability: parseSelection(value.deviceAvailability),
      }
    : blank;
const asSelectionPayload = (value: string | number): string =>
  JSON.stringify(value ? [value] : []);
const scheduleLabel = (item: ScheduleOption): string =>
  [item.days?.join(", "), item.timeSlot].filter(Boolean).join(" · ") ||
  String(optionValue(item));
export default function LearningProfilePage() {
  const [form, setForm] = useState<LearningProfileForm>(blank);
  const [initialized, setInitialized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);
  const profile = useApiResource(
    (signal) =>
      learningProfilesApi.getMine({ signal }).catch((error: unknown) => {
        const apiError = normalizeApiError(error);
        return apiError.status === 404 ? null : Promise.reject(apiError);
      }),
    [],
  );
  const lookups = useApiResource(async (signal) => {
    const [levels, devices, schedules, skills] = await Promise.all([
      lookupsApi.learningLevels({ signal }),
      lookupsApi.deviceOptions({ signal }),
      lookupsApi.scheduleOptions({ signal }),
      lookupsApi.skillAreas({ signal }),
    ]);
    return { levels, devices, schedules, skills };
  }, []);
  const currentForm =
    !initialized && profile.data ? normalizeProfile(profile.data) : form;
  const change = <K extends keyof LearningProfileForm>(
    key: K,
    value: LearningProfileForm[K],
  ) => {
    if (!initialized) setInitialized(true);
    setForm({ ...currentForm, [key]: value });
  };
  const save = async () => {
    if (
      busy ||
      !currentForm.preferredSchedule ||
      !currentForm.targetSkills ||
      !currentForm.deviceAvailability
    )
      return;
    setBusy(true);
    try {
      const input: LearningProfileInput = {
        ...currentForm,
        preferredSchedule: asSelectionPayload(currentForm.preferredSchedule),
        learningGoals: currentForm.learningGoals || null,
        selfAssessedLevel: currentForm.selfAssessedLevel || null,
        targetSkills: asSelectionPayload(
          Number(currentForm.targetSkills) || currentForm.targetSkills,
        ),
        deviceAvailability: asSelectionPayload(currentForm.deviceAvailability),
      };
      await learningProfilesApi.updateMine(input);
      setNotice({ tone: "success", text: "Learning profile updated." });
      profile.reload();
      setInitialized(false);
    } catch (error) {
      setNotice({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      setBusy(false);
    }
  };
  if (profile.loading || lookups.loading) return <SkeletonState />;
  if (profile.error || lookups.error)
    return (
      <ErrorState
        error={profile.error || lookups.error}
        onRetry={() => {
          profile.reload();
          lookups.reload();
        }}
      />
    );
  const lookupData = lookups.data;
  if (!lookupData)
    return (
      <ErrorState error={{ message: "Lookup options are unavailable." }} />
    );
  const currentLevelLabel =
    lookupData.levels.find((l) => optionValue(l) === currentForm.selfAssessedLevel)?.label ||
    currentForm.selfAssessedLevel ||
    "Not set";
  const currentSkillLabel =
    lookupData.skills.find((s) => String(s.id) === String(currentForm.targetSkills))?.name ||
    "Not set";
  const currentDeviceLabel =
    lookupData.devices.find((d) => optionValue(d) === currentForm.deviceAvailability)?.label ||
    currentForm.deviceAvailability ||
    "Not set";

  const handleDiscard = () => {
    if (profile.data) {
      setForm(normalizeProfile(profile.data));
    } else {
      setForm(blank);
    }
    setInitialized(false);
  };

  const selectClassName =
    "w-full min-h-[42px] rounded-lg border border-line bg-white px-3.5 py-2 text-sm text-ink transition-colors focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600";

  return (
    <main className="grid gap-6">
      <PageHeader
        eyebrow="STUDENT · PERSONALIZATION"
        title="Learning profile"
        description="Keep your goals, self-assessed level, preferred schedule, target skills, and device access up to date."
      />

      {/* Guidance Banner */}
      <section className="flex flex-col sm:flex-row items-start gap-4 rounded-xl border border-brand-800/15 bg-gradient-to-r from-brand-50/80 via-white to-brand-50/40 p-5 shadow-xs">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-100 text-brand-700">
          <Sparkles size={20} />
        </div>
        <div className="space-y-1 text-xs">
          <strong className="text-sm font-bold text-brand-900 block">
            Why keep your profile updated?
          </strong>
          <p className="text-ink-muted leading-relaxed m-0">
            Coordinators and mentors use this information to match you into the best-fitting class, schedule live sessions that accommodate your availability, and adapt English materials to your learning goals and equipment.
          </p>
        </div>
      </section>

      {/* Current Settings Overview Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="flex items-center gap-3 rounded-xl border border-line bg-white p-3.5 shadow-xs">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
            <Award size={18} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
              Level
            </span>
            <p className="text-sm font-extrabold text-ink truncate m-0">
              {currentLevelLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-line bg-white p-3.5 shadow-xs">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
            <Target size={18} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
              Target Skill
            </span>
            <p className="text-sm font-extrabold text-ink truncate m-0">
              {currentSkillLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-line bg-white p-3.5 shadow-xs">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700">
            <Laptop size={18} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
              Primary Device
            </span>
            <p className="text-sm font-extrabold text-ink truncate m-0">
              {currentDeviceLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-line bg-white p-3.5 shadow-xs">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--yellow-100)] text-[var(--yellow-800)]">
            <Calendar size={18} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
              Schedule Set
            </span>
            <p className="text-sm font-extrabold text-ink truncate m-0">
              {currentForm.preferredSchedule ? "Configured" : "Not set"}
            </p>
          </div>
        </div>
      </div>

      {/* Main Settings Form */}
      <div className="rounded-xl border border-line bg-white p-6 shadow-xs">
        <div className="border-b border-line pb-4 mb-6">
          <h2 className="text-base font-extrabold text-ink m-0">
            Profile Preferences & Goals
          </h2>
          <p className="text-xs text-ink-muted mt-1 mb-0">
            Fill in all required fields to help us tailor your educational journey.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Field label="Preferred schedule" required>
            <select
              className={selectClassName}
              value={currentForm.preferredSchedule}
              onChange={(event) =>
                change("preferredSchedule", event.target.value)
              }
            >
              <option value="">Select a schedule</option>
              {lookupData.schedules.map((item) => (
                <option key={optionValue(item)} value={optionValue(item)}>
                  {scheduleLabel(item)}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Self-assessed level">
            <select
              className={selectClassName}
              value={currentForm.selfAssessedLevel || ""}
              onChange={(event) =>
                change("selfAssessedLevel", event.target.value)
              }
            >
              <option value="">Select a level</option>
              {lookupData.levels.map((item) => (
                <option key={optionValue(item)} value={optionValue(item)}>
                  {optionValue(item)}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Device availability" required>
            <select
              className={selectClassName}
              value={currentForm.deviceAvailability || ""}
              onChange={(event) =>
                change("deviceAvailability", event.target.value)
              }
            >
              <option value="">Select a device option</option>
              {lookupData.devices.map((item) => (
                <option key={optionValue(item)} value={optionValue(item)}>
                  {optionValue(item)}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Target skill" required>
            <select
              className={selectClassName}
              value={currentForm.targetSkills || ""}
              onChange={(event) => change("targetSkills", event.target.value)}
            >
              <option value="">Select a skill</option>
              {lookupData.skills.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>

          <div className="col-span-full">
            <Field label="Learning goals">
              <textarea
                className="w-full rounded-lg border border-line bg-white p-3 text-sm text-ink transition-colors focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 resize-y"
                rows={4}
                maxLength={1000}
                placeholder="Describe your learning aspirations (e.g., gain confidence in conversational English, prepare for high school exams, improve pronunciation)..."
                value={currentForm.learningGoals || ""}
                onChange={(event) => change("learningGoals", event.target.value)}
              />
            </Field>
          </div>

          <div className="col-span-full flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-line">
            {initialized && (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={handleDiscard}
              >
                Discard changes
              </Button>
            )}
            <Button
              icon={Save}
              disabled={
                busy ||
                !currentForm.preferredSchedule ||
                !currentForm.targetSkills ||
                !currentForm.deviceAvailability
              }
              onClick={save}
            >
              {busy ? "Saving…" : "Save learning profile"}
            </Button>
          </div>
        </div>
      </div>
      {notice ? (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      ) : null}
    </main>
  );
}
