import { useState } from "react";
import { Headphones } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { PrivateAudioPlayer } from "@/components/common/PrivateAudioPlayer";
import { materialsApi } from "@/features/materials/api/materialsApi";
import type { Material } from "@/features/materials/types";
import { useTranslation } from "@/shared/i18n";
export function MaterialAudioButton({ material }: { material: Material }) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation();
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        icon={Headphones}
        onClick={() => setOpen(true)}
      >
        {t("common:exerciseAudio.listen")}
      </Button>
      {open && (
        <Modal
          open
          title={material.title}
          onClose={() => setOpen(false)}
          size="md"
        >
          <PrivateAudioPlayer
            title={material.title}
            loadUrl={async () => (await materialsApi.access(material.id)).url}
          />
        </Modal>
      )}
    </>
  );
}
