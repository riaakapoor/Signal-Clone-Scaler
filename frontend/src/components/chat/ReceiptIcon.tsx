"use client";

import type { MessageStatus } from "@/types";

interface ReceiptIconProps {
  status: MessageStatus;
  className?: string;
}

export function ReceiptIcon({ status, className = "h-3.5 w-3.5" }: ReceiptIconProps) {
  if (status === "sending") {
    return (
      <svg
        viewBox="0 0 16 16"
        fill="none"
        aria-label="Sending"
        className={`${className} opacity-80`}
      >
        <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.4" />
        <path
          d="M8 4.5V8L10.2 9.5"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (status === "sent") {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-label="Sent" className={className}>
        <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.35" />
        <path
          d="M5.2 8.2L7.1 10.1L10.8 6.1"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (status === "delivered") {
    return (
      <svg viewBox="0 0 20 16" fill="none" aria-label="Delivered" className={className}>
        <circle cx="7" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.3" />
        <path
          d="M4.8 8.1L6.3 9.6L9.4 6.4"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx="13"
          cy="8"
          r="5.5"
          fill="var(--receipt-bg, #3A76F0)"
          stroke="currentColor"
          strokeWidth="1.3"
        />
        <path
          d="M10.8 8.1L12.3 9.6L15.4 6.4"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // Read: solid filled double circles with contrasting checks
  return (
    <svg viewBox="0 0 20 16" fill="none" aria-label="Read" className={className}>
      <circle cx="7" cy="8" r="5.75" fill="currentColor" />
      <path
        d="M4.8 8.1L6.3 9.6L9.4 6.4"
        stroke="var(--receipt-bg, #3A76F0)"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="13"
        cy="8"
        r="5.75"
        fill="currentColor"
        stroke="var(--receipt-bg, #3A76F0)"
        strokeWidth="1.1"
      />
      <path
        d="M10.8 8.1L12.3 9.6L15.4 6.4"
        stroke="var(--receipt-bg, #3A76F0)"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
