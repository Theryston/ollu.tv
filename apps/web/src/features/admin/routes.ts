import { adminIdSchema, adminVisitorQuerySchema } from "@ollu/contracts";

export const directory = "/admin/visitors";

export function visitorUrl(id: string) {
  return `${directory}/${id}`;
}

export function conversationUrl(id: string) {
  return `/admin/conversations/${id}`;
}

// Return only a known local route, including any valid list filters.
export function returnDestination(value: unknown) {
  if (typeof value !== "string") return directory;
  const [path, query] = value.split("?");
  if (path === directory || path === "/admin/reports" || path === "/admin/appeals") {
    const filters = Object.fromEntries(new URLSearchParams(query));
    return adminVisitorQuerySchema.safeParse(filters).success ? value : path;
  }
  const match = path?.match(/^\/admin\/(visitors|reports|conversations)\/([^/]+)(\/bans)?$/);
  if (!match || !adminIdSchema.safeParse({ id: match[2] }).success) return directory;
  if (match[3] && match[1] !== "visitors") return directory;
  if (match[1] === "visitors" && !match[3] && query && /^page=[1-9]\d{0,6}$/.test(query)) {
    return match[0] + "?" + query;
  }
  return match[0];
}
