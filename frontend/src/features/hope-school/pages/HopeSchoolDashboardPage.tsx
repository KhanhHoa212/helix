import {
  ClipboardList,
  FileSpreadsheet,
  School,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import RoleDashboardHero from "@/components/common/RoleDashboardHero";
import { InlineNotice, buttonClassName } from "@/components/ui";

export default function HopeSchoolDashboardPage() {
  return (
    <div className="grid gap-5">
      <RoleDashboardHero
        role="hope-school"
        eyebrow="HOPE SCHOOL · OVERVIEW"
        title={<>Support every learner </>}
        accent="from the first step."
        description="Prepare student lists, submit them for review, and follow the decisions on your submissions."
        image="/assets/page-headers/people.jpg"
        imageAlt="Hope School learners working together"
        meta={[
          { icon: School, label: "School representative" },
          { icon: Users, label: "Student intake" },
          { icon: ShieldCheck, label: "Your submitted lists" },
        ]}
      />
      <div className="grid gap-5 md:grid-cols-2">
        <section className="rounded-xl border border-line bg-white p-6">
          <FileSpreadsheet className="mb-4 text-brand-700" size={28} />
          <h2 className="text-lg font-bold text-ink">Prepare a student list</h2>
          <p className="my-3 text-sm text-ink-muted">
            Download the Excel template, upload up to 500 students, and correct
            every validation error before submitting for review.
          </p>
          <Link className={buttonClassName()} to="/hope-school-rep/import">
            Import students
          </Link>
        </section>
        <section className="rounded-xl border border-line bg-white p-6">
          <ClipboardList className="mb-4 text-brand-700" size={28} />
          <h2 className="text-lg font-bold text-ink">
            Follow review decisions
          </h2>
          <p className="my-3 text-sm text-ink-muted">
            See pending, approved, and rejected submissions. Reviewers can
            explain corrections needed before you upload a new list.
          </p>
          <Link
            className={buttonClassName({ variant: "secondary" })}
            to="/hope-school-rep/import/history"
          >
            View import history
          </Link>
        </section>
      </div>
      <InlineNotice title="Enrollment tracking is not available yet">
        Approved imports create student accounts awaiting activation. Program
        management, enrollment, and class placement remain the Coordinator’s
        responsibility. Enrollment progress and reports will appear here when
        those services are available.
      </InlineNotice>
    </div>
  );
}
