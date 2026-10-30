import AssignmentFormDialog from "@/features/mentor/components/AssignmentFormDialog";

interface CreateExerciseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
  classId: number;
  sessionId?: number | null;
  sessionTitle?: string | null;
}

// Compatibility entry point. Creation is owned by the same dialog used on the
// Assignments page, so Class/Session cannot drift into a second form again.
export function CreateExerciseModal({
  isOpen,
  onClose,
  onCreated,
  classId,
  sessionId,
  sessionTitle,
}: CreateExerciseModalProps) {
  if (!isOpen) return null;
  return (
    <AssignmentFormDialog
      key={`${classId}:${sessionId ?? "class"}`}
      initialClassId={classId}
      initialSessionId={sessionId}
      sessionTitle={sessionTitle}
      onClose={onClose}
      onSaved={onCreated}
    />
  );
}
