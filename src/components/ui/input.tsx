import * as React from "react";

import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, onWheel, onKeyDown, ...props }, ref) => {
    const isNumber = type === "number";
    return (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-xl border border-input bg-card px-3 py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-primary/60 focus-visible:ring-4 focus-visible:ring-ring/15 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          // Number boxes (amounts): no up/down arrows.
          isNumber && "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
          className,
        )}
        // Scrolling the mouse wheel over a selected number box used to change the
        // amount by mistake. Leave the box instead, so the wheel scrolls the page.
        onWheel={(e) => {
          if (isNumber && document.activeElement === e.currentTarget) e.currentTarget.blur();
          onWheel?.(e);
        }}
        // Up/Down arrow keys also changed the amount; only typed digits change it now.
        onKeyDown={(e) => {
          if (isNumber && (e.key === "ArrowUp" || e.key === "ArrowDown")) e.preventDefault();
          onKeyDown?.(e);
        }}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
