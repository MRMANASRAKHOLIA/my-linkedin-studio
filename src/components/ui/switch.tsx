"use client";

import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

const Root = SwitchPrimitive.Root;
const Thumb = SwitchPrimitive.Thumb;

const Switch = React.forwardRef<
  React.ElementRef<typeof Root>,
  React.ComponentPropsWithoutRef<typeof Root>
>(({ className, ...props }, ref) => (
  <Root
    ref={ref}
    className={cn(
      "inline-flex items-center shrink-0 cursor-pointer rounded-full border border-input shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input",
      className
    )}
    {...props}
  >
    <Thumb
      className={cn(
        "block h-5 w-5 rounded-full bg-background shadow-ring border border-ring transition-transform data-[state=checked]:translate-x-5"
      )}
    />
  </Root>
));
Switch.displayName = "Switch";

export { Switch };
