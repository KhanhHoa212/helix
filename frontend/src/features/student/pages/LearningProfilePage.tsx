import { useState } from "react";
import { Save } from "lucide-react";
import { Button, Field, PageHeader, Section, Toast } from "@/components/ui";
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
  return (
    <>
      <PageHeader
        eyebrow="STUDENT"
        title="Learning profile"
        description="Keep your goals, level, schedule, skills, and device access up to date."
      />
      <Section>
        <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
          <Field label="Preferred schedule" required>
            <select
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
          <Field label="Learning goals">
            <textarea
              rows={5}
              maxLength={1000}
              value={currentForm.learningGoals || ""}
              onChange={(event) => change("learningGoals", event.target.value)}
            />
          </Field>
          <div className="col-span-full mt-5 flex items-center justify-end gap-[9px] max-md:col-auto">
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
      </Section>
      {notice ? (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      ) : null}
    </>
  );
}
