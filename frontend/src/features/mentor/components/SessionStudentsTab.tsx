import { useState } from "react";
import { ArrowLeft, Users } from "lucide-react";
import { Button } from "@/components/ui";
import { AttendanceRollCallSheet } from "@/features/attendance/components/AttendanceRollCallSheet";
import { useTranslation } from "@/shared/i18n";
import { ClassAttendanceSummary } from "./ClassAttendanceSummary";

type Props = { sessionId: number; classId: number; isSessionMentor: boolean };

export function SessionStudentsTab({
  sessionId,
  classId,
  isSessionMentor,
}: Props) {
  const { t } = useTranslation();
  const [overview, setOverview] = useState(false);

  if (overview) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="m-0 text-base font-bold text-ink">
            {t("attendanceSheet:title")}
          </h3>
          <Button
            variant="secondary"
            size="sm"
            icon={ArrowLeft}
            className="rounded-xl font-medium"
            onClick={() => setOverview(false)}
          >
            {t("attendanceSheet:back")}
          </Button>
        </div>
        <ClassAttendanceSummary classId={classId} />
      </div>
    );
  }

  return (
    <AttendanceRollCallSheet
      sessionId={sessionId}
      mode="mentor"
      isSessionMentor={isSessionMentor}
      headerAction={({ busy, dirty }) => (
        <Button
          variant="secondary"
          size="sm"
          icon={Users}
          className="rounded-xl font-medium"
          disabled={busy || dirty}
          onClick={() => setOverview(true)}
        >
          {t("attendanceSheet:overview")}
        </Button>
      )}
    />
  );
}
