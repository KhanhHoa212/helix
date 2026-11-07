import { useRef } from "react";
import { Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import {
  CatalogAuthoringForm,
  type SaveAction,
} from "../editor/CatalogAuthoringForm";
import { createEditorDraft } from "../editor/catalogEditorModel";
import { useCatalogLookups } from "../editor/CatalogLookupContext";
import type {
  CatalogBankType,
  CatalogEntryDto,
  CatalogQuestionDraftPayload,
  CatalogQuestionSetDraftPayload,
  CatalogSkillCode,
  CefrBand,
} from "../types/catalog";

export interface ItemAndSetEditorDrawerProps {
  open: boolean;
  mode: "question" | "questionSet";
  bankType: CatalogBankType;
  defaultSkillCode?: CatalogSkillCode | null;
  defaultGroupKey?: string | null;
  defaultCefr?: CefrBand | null;
  editingEntry?: CatalogEntryDto | null;
  isSaving?: boolean;
  uploadAudio?: (file: File) => Promise<{ storageKey: string; url: string }>;
  onClose: () => void;
  onSaveQuestion: (
    draft: CatalogQuestionDraftPayload,
    action: SaveAction,
  ) => void | Promise<void>;
  onSaveQuestionSet: (
    draft: CatalogQuestionSetDraftPayload,
    action: SaveAction,
  ) => void | Promise<void>;
}

export function ItemAndSetEditorDrawer(props: ItemAndSetEditorDrawerProps) {
  const { t } = useTranslation();
  const lookups = useCatalogLookups();
  const host = useRef<HTMLDivElement>(null);
  if (!props.open) return null;

  return (
    <Modal
      open={props.open}
      title={t(
        props.mode === "question"
          ? props.editingEntry
            ? "assessments:authoring.editQuestion"
            : "assessments:authoring.newQuestion"
          : props.editingEntry
            ? "assessments:authoring.editSet"
            : "assessments:authoring.newSet",
      )}
      hideHeader
      onClose={() =>
        host.current
          ?.querySelector<HTMLButtonElement>("[data-authoring-close]")
          ?.click()
      }
      overlayClassName="items-stretch justify-end p-0 md:p-0"
      dialogClassName="h-[100dvh] max-h-[100dvh] w-full max-w-4xl rounded-none border-y-0 border-r-0 md:max-h-[100dvh] xl:max-w-5xl"
      contentClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
    >
      <div ref={host} className="flex min-h-0 min-w-0 flex-1 flex-col">
        <CatalogAuthoringForm
          key={`${props.mode}:${props.editingEntry?.id ?? "new"}`}
          initial={createEditorDraft(
            props.mode,
            props.bankType,
            props.editingEntry ?? null,
            props.defaultSkillCode,
            props.defaultGroupKey,
            props.defaultCefr ?? null,
            lookups,
          )}
          presentation="panel"
          onClose={props.onClose}
          onSaveQuestion={props.onSaveQuestion}
          onSaveQuestionSet={props.onSaveQuestionSet}
          uploadAudio={props.uploadAudio}
        />
      </div>
    </Modal>
  );
}
