import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A native <select> styled like the app's fields: keeps the platform picker, keyboard and screen-reader
 * behaviour, and follows light/dark through `color-scheme`. Pass label/id as for any select.
 */
function NativeSelect({ className, wrapperClassName, ...props }: React.ComponentProps<"select"> & { wrapperClassName?: string }) {
  return (
    <div data-slot="native-select" className={cn("relative", wrapperClassName)}>
      <select className={cn("field cursor-pointer appearance-none pr-10", className)} {...props} />
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
    </div>
  );
}

export { NativeSelect };
