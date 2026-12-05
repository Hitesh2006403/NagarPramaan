import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        primary: "bg-primary text-white hover:bg-primary-hover shadow-xs",
        secondary: "bg-secondary text-white hover:bg-secondary-hover shadow-xs",
        outline:
          "border border-border-strong bg-surface text-foreground hover:bg-muted/80",
        ghost: "text-foreground-secondary hover:bg-muted hover:text-foreground",
        danger:
          "bg-status-red-accent text-white hover:bg-status-red-fg shadow-xs",
        success:
          "bg-status-green-accent text-white hover:bg-status-green-fg shadow-xs",
        warning:
          "bg-status-amber-accent text-foreground hover:bg-status-amber-border shadow-xs",
      },
      size: {
        sm: "min-h-[40px] sm:min-h-[36px] px-3.5 text-xs",
        md: "min-h-[44px] sm:min-h-[42px] px-4 text-sm",
        lg: "min-h-[48px] px-5 text-sm sm:text-base",
        icon: "h-11 w-11 sm:h-10 sm:w-10",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { buttonVariants };
