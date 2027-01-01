// Only messages written for the UI may cross this boundary.
export class UserError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export function userMessage(error: unknown) {
  return error instanceof UserError
    ? error.message
    : "Something went wrong. Please try again.";
}

export const dailyLimitMessage = "Daily limit reached.";
export const minuteLimitMessage = "Please try again shortly.";
const instructions = new Map<string, string>([
  ["Daily AI limit reached", dailyLimitMessage],
  ["Please wait a minute before sending more messages.", minuteLimitMessage],
  ["Travel assistant is busy. Try again later.", minuteLimitMessage],
  ["Already a member", "This person is already on the trip."],
  ["Verify your primary email", "Verify your email before continuing."],
  ["Trip is archived", "Archived trips can’t be changed."],
  ["Settle balances first", "Settle outstanding balances first."],
  ["Settle this member’s balance first", "Settle this member’s balance first."],
  ["Expense is locked or void", "This expense can no longer be changed."],
  ["Repayment already pending", "This payment is waiting for confirmation."],
  [
    "Recipient needs editor access to confirm",
    "The recipient needs editor access to confirm the payment.",
  ],
  [
    "Check split amounts and participants",
    "Check the amounts and people in the split.",
  ],
  ["Check activity dates and times", "Check the activity date and time."],
  [
    "Move activities inside the new dates first",
    "Some activities fall outside the new dates. Move them first.",
  ],
  ["Trip file limit reached", "This trip has reached its file limit."],
  ["Unexpected file type or size", "Choose a PDF or image up to 2 MB."],
  [
    "Trip changed. Refresh and try again.",
    "The trip changed. Review the latest details and try again.",
  ],
]);

export function requestError(status: number, detail: unknown, path: string) {
  if (path === "/ai/chat" || path === "/ai/itinerary") {
    if (status === 429 && detail !== "Daily AI limit reached") return new UserError(minuteLimitMessage, status);
    if (status === 503) return new UserError("AI is currently unavailable.", status);
    if (status >= 500 && path === "/ai/chat") return new UserError("Something went wrong.", status);
  }
  const message =
    typeof detail === "string" && status < 500
      ? instructions.get(detail)
      : undefined;
  if (message) return new UserError(message, status);
  const messages: Record<number, string> = {
    400: "Check the details and try again.",
    401: "Please sign in again.",
    403: "You don’t have access to this.",
    404: /^\/trips\/[^/]+$/.test(path) ? "Trip not found." : "Item not found.",
    409: "Something changed. Refresh and try again.",
    413: "This file is too large.",
    429: "Please wait a moment and try again.",
  };
  return new UserError(
    messages[status] ?? "Something went wrong. Please try again.",
    status >= 400 ? status : 502,
  );
}

export function temporary(error: unknown) {
  return (
    error instanceof UserError &&
    (error.status === 0 || (error.status ?? 0) >= 500)
  );
}
