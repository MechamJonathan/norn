import type { ComponentType, ReactNode } from "react";
import { SagaNav } from "../features/sagas/SagaNav";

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
  icon: ReactNode;
  /** Optional links shown under the tool when the bar is expanded (e.g. the Quest Board's Sagas). */
  Subnav?: ComponentType;
};

export const TOOLS: Tool[] = [
  {
    id: "board",
    name: "Quest Board",
    to: "/", // opens the Saga used last
    isActive: (path) => path === "/" || path.startsWith("/s/"),
    Subnav: SagaNav,
    icon: (
      // Three columns: Skuld, Verdandi, Urd.
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="2" y="3" width="4.5" height="14" />
        <rect x="7.75" y="3" width="4.5" height="9" />
        <rect x="13.5" y="3" width="4.5" height="11.5" />
      </svg>
    ),
  },
  {
    id: "sagas",
    name: "Sagas",
    to: "/sagas",
    isActive: (path) => path === "/sagas",
    icon: (
      // A stack of Sagas.
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M10 2L18 6L10 10L2 6Z" />
        <path d="M2 10L10 14L18 10" />
        <path d="M2 14L10 18L18 14" />
      </svg>
    ),
  },
];
