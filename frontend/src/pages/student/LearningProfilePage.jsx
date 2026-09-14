import React, { useState } from "react";
import { Save } from "lucide-react";
import {
  Button,
  Field,
  InlineNotice,
  PageHeader,
  Section,
  Toast,
} from "../../components/UI";
import { ErrorState, SkeletonState } from "../../components/AsyncStates";
import { learningProfilesApi } from "../../features/student/api/learningProfilesApi";
import { lookupsApi } from "../../features/lookups/api/lookupsApi";
import { useApiResource } from "../../shared/hooks/useApiResource";
import { normalizeApiError } from "../../shared/api/apiError";

const blank = {
  preferredSchedule: "",
  learningGoals: "",
  selfAssessedLevel: "",
  targetSkills: "",
  deviceAvailability: "",
};
const optionValue = (item) => item.value ?? item.name ?? item.id;
const parseSelection = (value) => {
  if (!value) return "";
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) && parsed.length ? String(parsed[0]) : "";
  } catch {
    return String(value);
  }
};
const normalizeProfile = (value) =>
  value
    ? {
        ...blank,
        ...value,
        preferredSchedule: parseSelection(value.preferredSchedule),
        targetSkills: parseSelection(value.targetSkills),
        deviceAvailability: parseSelection(value.deviceAvailability),
      }
    : blank;
const asSelectionPayload = (value) => JSON.stringify(value ? [value] : []);
const scheduleLabel = (item) =>
  [item.days?.join(", "), item.timeSlot].filter(Boolean).join(" · ") ||
  String(optionValue(item));
export default function LearningProfilePage() {
  const [form, setForm] = useState(blank);
  const [initialized, setInitialized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const profile = useApiResource(
    (signal) =>
      learningProfilesApi
        .getMine({ signal })
        .catch((error) =>
          error.status === 404 ? null : Promise.reject(error),
        ),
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
  const change = (key, value) => {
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
      await learningProfilesApi.updateMine({
        ...currentForm,
        preferredSchedule: asSelectionPayload(currentForm.preferredSchedule),
        learningGoals: currentForm.learningGoals || null,
        selfAssessedLevel: currentForm.selfAssessedLevel || null,
        targetSkills: asSelectionPayload(
          Number(currentForm.targetSkills) || currentForm.targetSkills,
        ),
        deviceAvailability: asSelectionPayload(currentForm.deviceAvailability),
      });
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
  return (
    <>
      <PageHeader
        eyebrow="STUDENT"
        title="Learning profile"
        description="Keep your goals, level, schedule, skills, and device access up to date."
      />
      <Section>
        <div className="form-grid">
          <Field label="Preferred schedule" required>
            <select
              value={currentForm.preferredSchedule}
              onChange={(event) =>
                change("preferredSchedule", event.target.value)
              }
            >
              <option value="">Select a schedule</option>
              {lookups.data.schedules.map((item) => (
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
              {lookups.data.levels.map((item) => (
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
              {lookups.data.devices.map((item) => (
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
              {lookups.data.skills.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Learning goals">
            <textarea
              rows="5"
              maxLength="1000"
              value={currentForm.learningGoals || ""}
              onChange={(event) => change("learningGoals", event.target.value)}
            />
          </Field>
          {notice?.tone === "danger" ? (
            <InlineNotice tone="danger" title="Unable to save">
              {notice.text}
            </InlineNotice>
          ) : null}
          <div className="form-actions">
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
