/** Daily visitor counts, shared by the API route and the /admin page. */
export interface VisitDay {
  day: string;
  devices: number;
  ips: number;
  views: number;
}

export const VISIT_DAYS = 30;

/** Everything the admin dashboard shows at first. */
export interface AdminSummary {
  /** Last VISIT_DAYS days, newest first. */
  days: VisitDay[];
  /** Different devices over the last 7 and 30 days. */
  devices7: number;
  devices30: number;
  /** Interviews saved online in the last 30 days. */
  interviews: number;
}

/** The calendar day (YYYY-MM-DD) in the site's time zone. */
export const visitDay = (at = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.VISIT_TIMEZONE || "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);

/** One device's visits on one day, as listed in the admin visit log. */
export interface VisitEntry {
  /** Shortened device id. */
  device: string;
  /** Shortened IP hash: the same code means the same address. */
  ip: string | null;
  userAgent: string;
  views: number;
  firstSeen: string;
  lastSeen: string;
}

export const MAX_VISIT_LOG = 500;
