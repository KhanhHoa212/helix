import { useState } from "react";
import {
  Bell,
  BellOff,
  Calendar,
  CheckCheck,
  ClipboardCheck,
  ArrowRight,
  Info,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, PageHeader } from "@/components/ui";

type NotificationCategory = "all" | "classes" | "assignments" | "system";

export default function NotificationCenterPage() {
  const navigate = useNavigate();
  const [activeCategory, setActiveCategory] = useState<NotificationCategory>("all");

  return (
    <main className="grid gap-6">
      <PageHeader
        eyebrow="ACCOUNT · NOTIFICATION CENTER"
        title="Notifications"
        description="Stay updated with announcements, class schedule changes, and assignment grading feedback."
        actions={
          <Button
            variant="ghost"
            icon={CheckCheck}
            onClick={() => undefined}
            className="text-xs"
          >
            Mark all as read
          </Button>
        }
      />

      {/* Category Tabs */}
      <div className="flex items-center gap-1.5 p-1 bg-[#f1f5f7] rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setActiveCategory("all")}
          className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
            activeCategory === "all"
              ? "bg-white text-brand-900 shadow-xs"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          All
        </button>
        <button
          type="button"
          onClick={() => setActiveCategory("classes")}
          className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
            activeCategory === "classes"
              ? "bg-white text-brand-900 shadow-xs"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          Classes & Sessions
        </button>
        <button
          type="button"
          onClick={() => setActiveCategory("assignments")}
          className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
            activeCategory === "assignments"
              ? "bg-white text-brand-900 shadow-xs"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          Assignments & Grades
        </button>
        <button
          type="button"
          onClick={() => setActiveCategory("system")}
          className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
            activeCategory === "system"
              ? "bg-white text-brand-900 shadow-xs"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          System announcements
        </button>
      </div>

      {/* Empty State Card */}
      <div className="flex flex-col items-center justify-center rounded-2xl border border-line bg-white p-12 text-center shadow-xs">
        <div className="grid h-16 w-16 place-items-center rounded-2xl bg-brand-50 text-brand-700 mb-4">
          <BellOff size={28} />
        </div>
        <h2 className="text-lg font-extrabold text-ink mb-1">
          You're all caught up!
        </h2>
        <p className="max-w-md text-xs leading-relaxed text-ink-muted mb-6">
          There are no new notifications in this category. Live session reminders, mentor evaluation notes, and system updates will be delivered here in real time.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button
            variant="primary"
            onClick={() => navigate("/student")}
          >
            Go to learning dashboard <ArrowRight size={16} />
          </Button>
          <Button
            variant="secondary"
            icon={Calendar}
            onClick={() => navigate("/student/sessions")}
          >
            View schedule
          </Button>
        </div>
      </div>
    </main>
  );
}
