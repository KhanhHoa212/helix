export default function BrandLogo({
  compact = false,
  inverse = false,
}: {
  compact?: boolean;
  inverse?: boolean;
}) {
  return (
    <div
      className={`brand-logo inline-flex min-w-0 items-center gap-3 ${compact ? "brand-logo--compact" : ""} ${inverse ? "brand-logo--inverse" : ""}`}
      aria-label="HELIX Hope School"
    >
      <div className="brand-logo__mark grid w-[43px] gap-1" aria-hidden="true">
        <span
          className={`block h-2 w-[41px] rounded-[1px_7px_7px_1px] ${inverse ? "bg-[#53b8e4]" : "bg-brand-600"}`}
        />
        <span className="ml-1.5 block h-2 w-[34px] rounded-[1px_7px_7px_1px] bg-accent-600" />
        <span className="ml-3 block h-2 w-[27px] rounded-[1px_7px_7px_1px] bg-[#22a84a]" />
      </div>
      <div className="brand-logo__text grid leading-none">
        <strong
          className={`${compact ? "text-[20px]" : "text-[25px]"} font-[850] italic tracking-[0.08em] ${inverse ? "text-white" : "text-brand-800"}`}
        >
          HELIX
        </strong>
        {!compact ? (
          <small
            className={`mt-1.5 text-[8px] font-extrabold tracking-[0.15em] ${inverse ? "text-white" : "text-ink-subtle"}`}
          >
            HOPE ENGLISH LEARNING
          </small>
        ) : null}
      </div>
    </div>
  );
}
