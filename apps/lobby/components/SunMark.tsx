"use client";
import { Fragment, type ReactNode } from "react";

/**
 * Sun (阳光) currency mark — design "Surya S": a sun disc with the letter S cut out.
 * Single-colour, follows text colour (like ₹). Source: content/art/pipeline/sun_symbol.py.
 */
const D = "M10.51 3.53 L12.00 0.00 L13.49 3.53ZM16.93 4.96 L20.49 3.51 L19.04 7.07ZM20.47 10.51 L24.00 12.00 L20.47 13.49ZM19.04 16.93 L20.49 20.49 L16.93 19.04ZM13.49 20.47 L12.00 24.00 L10.51 20.47ZM7.07 19.04 L3.51 20.49 L4.96 16.93ZM3.53 13.49 L0.00 12.00 L3.53 10.51ZM4.96 7.07 L3.51 3.51 L7.07 4.96ZM12 3.7a8.3 8.3 0 1 0 .001 0ZM11.54 15.2Q12.32 15.2 12.64 14.94Q12.96 14.69 12.96 14.36Q12.96 14.04 12.7 13.85Q12.44 13.67 11.98 13.49L11.3 13.26Q10.36 12.96 9.65 12.59Q8.93 12.23 8.52 11.64Q8.11 11.06 8.11 10.12Q8.11 8.75 9.17 7.92Q10.23 7.1 12.14 7.1Q13.08 7.1 13.81 7.28Q14.55 7.46 14.96 7.82Q15.37 8.18 15.37 8.75Q15.37 9.15 15.18 9.46Q14.98 9.77 14.71 9.98Q14.35 9.75 13.75 9.57Q13.16 9.4 12.44 9.4Q11.73 9.4 11.39 9.61Q11.04 9.82 11.04 10.12Q11.04 10.37 11.26 10.51Q11.49 10.66 11.88 10.79L12.74 11.08Q14.27 11.56 15.08 12.33Q15.89 13.1 15.89 14.38Q15.89 15.77 14.8 16.63Q13.71 17.5 11.62 17.5Q10.63 17.5 9.84 17.28Q9.05 17.06 8.59 16.65Q8.13 16.24 8.13 15.62Q8.13 15.15 8.39 14.83Q8.66 14.51 8.98 14.31Q9.45 14.67 10.1 14.94Q10.75 15.2 11.54 15.2Z";

export function SunMark({ className = "", title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={`inline-block h-[1em] w-[1em] shrink-0 align-[-0.14em] ${className}`} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <path fillRule="evenodd" d={D} />
    </svg>
  );
}

/** Renders a string, swapping every "☀" / "☀️" for the Sun mark. Lets i18n strings keep a plain token. */
export function SunText({ text }: { text: string }): ReactNode {
  const parts = text.split(/☀\uFE0F?/);
  if (parts.length === 1) return text;
  return parts.map((s, i) => <Fragment key={i}>{i > 0 && <SunMark title="Sun" />}{s}</Fragment>);
}
