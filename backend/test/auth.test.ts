import { describe, expect, test } from "vitest";
import { hashPassword, verifyPassword } from "../src/auth/passwords.js";
import { signAccessToken, verifyAccessToken } from "../src/auth/tokens.js";

describe("passwords", () => {
  test("round-trips a password", async () => {
    const hash = await hashPassword("correct-horse", 4);
    expect(await verifyPassword("correct-horse", hash)).toBe(true);
    expect(await verifyPassword("wrong-password", hash)).toBe(false);
  });
});

describe("access tokens", () => {
  test("round-trips a user", () => {
    const secret = "test-secret-value-123456";
    const token = signAccessToken({ id: "user-1", username: "ada" }, secret, "1h");
    expect(verifyAccessToken(token, secret)).toEqual({ id: "user-1", username: "ada" });
  });

  test("rejects a token signed with a different secret", () => {
    const token = signAccessToken({ id: "user-1", username: "ada" }, "test-secret-value-123456", "1h");
    expect(() => verifyAccessToken(token, "another-secret-value")).toThrow(/Sign in required/);
  });
});
