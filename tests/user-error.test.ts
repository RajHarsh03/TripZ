import { expect, it } from "vitest";
import { requestError, userMessage, temporary } from "../src/shared/user-error";

it("keeps technical details out of user messages", () => {
  const secret = "Internal server error: database connection failed";
  for (const status of [400, 401, 403, 404, 409, 429, 500, 502, 503]) {
    const error = requestError(status, secret, "/trips/123");
    expect(userMessage(error)).not.toContain("database");
    expect(temporary(error)).toBe(status >= 500);
  }
  expect(userMessage(new Error(secret))).toBe(
    "Something went wrong. Please try again.",
  );
  expect(userMessage(requestError(404, null, "/trips/123"))).toBe(
    "Trip not found.",
  );
});
