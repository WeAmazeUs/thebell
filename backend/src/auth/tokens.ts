import jwt from "jsonwebtoken";
import { AppError } from "../errors.js";

export function signAccessToken(
  user: { id: string; username: string },
  secret: string,
  expiresIn: jwt.SignOptions["expiresIn"] = "7d",
): string {
  return jwt.sign({ sub: user.id, username: user.username }, secret, { expiresIn });
}

export function verifyAccessToken(token: string, secret: string): { id: string; username: string } {
  try {
    const payload = jwt.verify(token, secret);
    if (typeof payload === "string" || typeof payload.sub !== "string" || typeof payload.username !== "string") {
      throw new Error("malformed");
    }
    return { id: payload.sub, username: payload.username };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(401, "Sign in required", "unauthorized");
  }
}
