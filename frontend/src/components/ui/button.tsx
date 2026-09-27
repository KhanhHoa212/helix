import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/shared/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-[5px] border border-transparent text-sm font-bold transition-[background,border-color,transform,box-shadow] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "border-primary bg-primary text-primary-foreground shadow-[0_2px_0_rgba(157,67,17,0.14)] hover:bg-accent-700",
        outline:
          "border-brand-700 bg-background text-brand-800 hover:bg-secondary",
        secondary:
          "border-secondary bg-secondary text-secondary-foreground hover:border-brand-100 hover:bg-brand-100",
        ghost: "bg-transparent text-brand-800 hover:bg-secondary",
        destructive:
          "border-destructive bg-destructive text-destructive-foreground hover:brightness-90 focus-visible:ring-destructive",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-[42px] px-4 py-[9px]",
        xs: "min-h-8 px-2.5 py-1 text-xs [&_svg]:size-3",
        sm: "min-h-[34px] px-[11px] py-1.5 text-xs [&_svg]:size-3.5",
        lg: "min-h-12 px-5 py-[11px]",
        icon: "size-[42px] p-0",
        "icon-xs": "size-8 p-0 [&_svg]:size-3",
        "icon-sm": "size-[34px] p-0 [&_svg]:size-3.5",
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
