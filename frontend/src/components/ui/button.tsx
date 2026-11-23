import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/shared/utils";

const buttonVariants = cva(
  "inline-flex max-w-full shrink-0 cursor-pointer select-none items-center justify-center gap-2 rounded-xl border border-transparent text-center text-sm font-semibold leading-5 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-brand-600 bg-brand-600 text-white hover:bg-brand-700",
        outline: "border-line-dark bg-white text-brand-800 hover:bg-brand-50",
        secondary: "border-line-dark bg-white text-ink hover:bg-slate-100",
        ghost: "bg-transparent text-brand-800 hover:bg-secondary",
        destructive:
          "border-destructive bg-destructive text-destructive-foreground hover:brightness-90 focus-visible:ring-destructive",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-11 px-4 py-2 md:min-h-10",
        xs: "min-h-8 px-2.5 py-1 text-xs [&_svg]:size-3",
        sm: "min-h-9 px-3 py-1.5 text-xs [&_svg]:size-3.5",
        lg: "min-h-12 px-5 py-[11px]",
        icon: "size-11 p-0 md:size-10",
        "icon-xs": "size-8 p-0 [&_svg]:size-3",
        "icon-sm": "size-9 p-0 [&_svg]:size-3.5",
        "icon-lg": "size-12 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
