import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from "react";
import { cn } from "@/shared/utils/cn";

function resize(element: HTMLTextAreaElement | null) {
  // Hidden passages are measured when their container becomes visible.
  if (!element?.clientWidth) return;
  element.style.height = "auto";
  const style = getComputedStyle(element);
  const border =
    parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
  element.style.height = `${element.scrollHeight + border}px`;
}

type AutoGrowTextareaProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "defaultValue"
> & { value: string };

/** Native textarea semantics, with content-driven height instead of a drag handle. */
export default function AutoGrowTextarea({
  className,
  value,
  rows = 1,
  placeholder,
  ...props
}: AutoGrowTextareaProps) {
  const elementRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    resize(elementRef.current);
  }, [value, rows, placeholder]);

  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    let disposed = false;
    void document.fonts.ready.then(() => {
      if (!disposed) resize(element);
    });
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      resize(element);
    });
    observer.observe(element);
    return () => {
      disposed = true;
      observer.disconnect();
    };
  }, []);

  return (
    <textarea
      {...props}
      ref={elementRef}
      rows={rows}
      value={value}
      placeholder={placeholder}
      className={cn(className, "box-border resize-none overflow-hidden")}
    />
  );
}
