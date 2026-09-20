import {
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  School,
  Send,
  ShieldCheck,
  Users,
} from "lucide-react";
import RoleDashboardHero from "@/components/common/RoleDashboardHero";
import { MetricStrip, Section, StatusBadge } from "@/components/ui";

const workflow = [
  {
    icon: FileSpreadsheet,
    step: "01",
    title: "Prepare learner records",
    detail: "Review names, contact details, and required learning information.",
  },
  {
    icon: Send,
    step: "02",
    title: "Submit for coordination",
    detail: "Send a complete learner list to the HELIX coordination team.",
  },
  {
    icon: ClipboardList,
    step: "03",
    title: "Track enrollment progress",
    detail: "Follow each learner from review through class placement.",
  },
];

export default function HopeSchoolDashboardPage() {
  return (
    <div className="grid gap-5">
      <RoleDashboardHero
        role="hope-school"
        eyebrow="HOPE SCHOOL · OVERVIEW"
        title={<>Support every learner </>}
        accent="from the first step."
        description="A clear representative workspace for preparing learner information and following enrollment readiness."
        image="/assets/page-headers/people.jpg"
        imageAlt="Hope School learners working together"
        meta={[
          { icon: School, label: "School representative" },
          { icon: Users, label: "Learner coordination" },
          { icon: ShieldCheck, label: "Protected records" },
        ]}
        status={{
          short: "HS",
          title: "Hope School partnership",
          detail: "Learner intake and enrollment overview",
          state: "Connected",
        }}
      />

      <MetricStrip
        items={[
          { label: "Learner records", value: "120", note: "Current intake" },
          { label: "Ready for review", value: "96", note: "Complete profiles" },
          {
            label: "Needs information",
            value: "14",
            note: "Follow-up required",
            tone: "warning",
          },
          { label: "Placed in classes", value: "82", note: "Current cycle" },
        ]}
      />

      <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)] gap-5 max-lg:grid-cols-1">
        <Section
          title="Enrollment journey"
          description="A simple view of the representative workflow."
        >
          <div className="grid grid-cols-3 gap-3 max-md:grid-cols-1">
            {workflow.map(({ icon: Icon, ...item }) => (
              <article
                key={item.step}
                className="relative overflow-hidden rounded-lg border border-line bg-white p-5 before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-gradient-to-r before:from-brand-700 before:to-accent-500 before:content-['']"
              >
                <div className="mb-5 flex items-center justify-between gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-md bg-brand-50 text-brand-700">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <strong className="text-2xl text-brand-100">
                    {item.step}
                  </strong>
                </div>
                <h2 className="m-0 text-base font-extrabold text-ink">
                  {item.title}
                </h2>
                <p className="mb-0 mt-2 text-xs leading-5 text-ink-muted">
                  {item.detail}
                </p>
              </article>
            ))}
          </div>
        </Section>

        <Section
          title="Intake readiness"
          description="What makes a learner record ready for review."
        >
          <div className="grid gap-3">
            {[
              "Identity details completed",
              "Contact information verified",
              "Learning information prepared",
              "Representative review completed",
            ].map((item, index) => (
              <div
                key={item}
                className="flex min-h-12 items-center justify-between gap-3 rounded-md border border-line bg-white px-3.5 py-2.5"
              >
                <span className="inline-flex items-center gap-2.5 text-xs font-semibold text-ink">
                  <CheckCircle2
                    size={17}
                    className={
                      index < 3 ? "text-[var(--green-700)]" : "text-ink-subtle"
                    }
                  />
                  {item}
                </span>
                <StatusBadge status={index < 3 ? "Completed" : "Upcoming"} />
              </div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
