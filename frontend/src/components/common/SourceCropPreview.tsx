import { useTranslation } from "@/shared/i18n";
import { useState } from "react";

export default function SourceCropPreview({
  src,
  x,
  y,
  width,
  height,
  naturalSize = false,
}: {
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
  naturalSize?: boolean;
}) {
  const { t } = useTranslation();
  const [ratio, setRatio] = useState(1);
  const [naturalWidth, setNaturalWidth] = useState(0);
  if (
    width <= 0 ||
    height <= 0 ||
    x < 0 ||
    y < 0 ||
    x + width > 1 ||
    y + height > 1
  )
    return <p role="alert"> {t("common:exerciseUi.invalidImageRegion")} </p>;
  return (
    <div
      className="relative mb-4 w-full overflow-hidden rounded-lg border border-line bg-white"
      style={{
        aspectRatio: (ratio * width) / height,
        maxWidth:
          naturalSize && naturalWidth ? naturalWidth * width : undefined,
      }}
    >
      <img
        src={src}
        alt={t("common:exerciseUi.studentImageRegion")}
        onLoad={(event) => {
          setNaturalWidth(event.currentTarget.naturalWidth);
          setRatio(
            event.currentTarget.naturalWidth /
              event.currentTarget.naturalHeight,
          );
        }}
        className="absolute max-w-none"
        style={{
          width: `${100 / width}%`,
          left: `${(-x / width) * 100}%`,
          top: `${(-y / height) * 100}%`,
        }}
      />
    </div>
  );
}
