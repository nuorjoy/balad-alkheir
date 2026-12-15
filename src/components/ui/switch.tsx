"use client"

import * as React from "react"
import * as SwitchPrimitive from "@radix-ui/react-switch"

import { cn } from "@/lib/utils"

// ============================================================
// Premium Switch — Balad Alkheir design system
// ------------------------------------------------------------
// • Compact track (h-5 w-9) with a soft brand gradient when ON
// • Crisp white thumb with a subtle ring + hover lift
// • Direction-aware: in RTL the thumb slides toward the visual
//   start when ON (exactly mirroring the LTR behaviour), so the
//   switch reads naturally in both Arabic and English layouts
// • Focus ring uses the brand token; disabled state is dimmed
// ============================================================

function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        // Base track — compact, rounded-full
        "peer inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-transparent",
        // Shadows: inset depth + soft drop shadow for a premium feel
        "shadow-[inset_0_1px_2px_rgba(6,26,22,0.18),0_1px_3px_rgba(6,26,22,0.10)]",
        // Checked (ON) — brand gradient
        "data-[state=checked]:bg-gradient-to-l data-[state=checked]:from-brand-500 data-[state=checked]:to-brand-600",
        // Unchecked (OFF) — soft neutral track
        "data-[state=unchecked]:bg-ink-soft/25 dark:data-[state=unchecked]:bg-white/15",
        // Focus
        "focus-visible:border-brand-400 focus-visible:ring-[3px] focus-visible:ring-brand-500/30 outline-none",
        // Transition + disabled
        "transition-all duration-200",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          // Thumb — white, small, crisp
          "pointer-events-none block size-4 rounded-full bg-white",
          // Premium thumb treatment
          "shadow-[0_1px_3px_rgba(6,26,22,0.35),0_0_0_1px_rgba(6,26,22,0.04)]",
          "transition-transform duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]",
          // LTR: OFF → left, ON → right
          "ltr:data-[state=unchecked]:translate-x-0.5",
          "ltr:data-[state=checked]:translate-x-[calc(100%-2px)]",
          // RTL: OFF → right, ON → left (mirrored)
          "rtl:data-[state=unchecked]:-translate-x-0.5",
          "rtl:data-[state=checked]:-translate-x-[calc(100%-2px)]"
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
