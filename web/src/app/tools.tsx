import type { ReactNode } from "react";

/**
 * Norn's tools, shown in the left tool bar in this order.
 * To add a tool: build its page, add its route in App.tsx, and add one entry here.
 */
export type Tool = {
  id: string;
  name: string;
  /** Where the tool bar link goes. */
  to: string;
  /** Whether the current page belongs to this tool (highlights it in the tool bar). */
  isActive: (pathname: string) => boolean;
  /** A 24×24 line icon drawn in `currentColor`. */
  icon: ReactNode;
};

export const TOOLS: Tool[] = [
  {
    id: "today",
    name: "Today",
    to: "/today",
    isActive: (path) => path === "/" || path === "/today", // "/" opens it (FR-TODAY-04)
    icon: (
      // The sun rising over the sea.
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6.5 15.5A5.5 5.5 0 0 1 17.5 15.5Z" fill="currentColor" fillOpacity="0.12" />
        <path d="M12 3.5V6.5M4.2 7.2L6.2 9.2M19.8 7.2L17.8 9.2" />
        <path d="M2 15.5H22" />
        <path d="M5 19Q7.3 17.4 9.7 19T14.3 19T19 19" strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    id: "board",
    name: "Quest Board",
    to: "/board", // opens the Saga used last
    isActive: (path) => path === "/board" || path.startsWith("/s/"),
    icon: (
      // An unrolled scroll: wooden rollers top and bottom, parchment with lines of writing.
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 5.5V18.5M18 5.5V18.5" />
        <path d="M6 5.5H18V18.5H6Z" fill="currentColor" fillOpacity="0.12" stroke="none" />
        <rect x="4" y="2.5" width="16" height="3" rx="1.5" />
        <rect x="4" y="18.5" width="16" height="3" rx="1.5" />
        <path d="M2.5 4H4M20 4H21.5M2.5 20H4M20 20H21.5" />
        <path d="M8.75 9.5H15.25M8.75 12.5H15.25M8.75 15.5H13" strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    id: "sagas",
    name: "Sagas",
    to: "/sagas",
    isActive: (path) => path === "/sagas",
    icon: (
      // A longship: curled dragon prow and stern, billowing striped sail, shields along the side.
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 15H21C19 19.5 5 19.5 3 15Z" />
        <path d="M21 15C22.6 12.4 22.4 8.4 20 7.5C18.6 7 17.7 8.6 18.8 9.3" />
        <path d="M3 15C1.5 13 1.6 10.1 3.3 9.5" />
        <path d="M12 15V2.5" />
        <path d="M6.5 4.4Q12 3.3 17.5 4.4Q18.7 8 17.5 11.6Q12 12.7 6.5 11.6Q5.3 8 6.5 4.4Z" />
        <path d="M9.4 4Q8.9 8 9.4 12M14.6 4Q15.1 8 14.6 12" strokeWidth="1" />
        <circle cx="7.5" cy="16.4" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="12" cy="16.6" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="16.5" cy="16.4" r="0.9" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    id: "hero",
    name: "Hero",
    to: "/hero",
    isActive: (path) => path === "/hero",
    icon: (
      // A horned Viking helmet with a nose guard.
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5.5 15V13A6.5 6.5 0 0 1 18.5 13V15Z" />
        <path d="M12 6.5V9" strokeWidth="1" />
        <path d="M12 15V20" />
        <path d="M5.5 15V19M18.5 15V19" />
        <path d="M6.2 10.4C3.4 9.8 2.4 7 3.2 4C3.9 6.4 5.4 7.6 7.4 8.2" />
        <path d="M17.8 10.4C20.6 9.8 21.6 7 20.8 4C20.1 6.4 18.6 7.6 16.6 8.2" />
      </svg>
    ),
  },
];
