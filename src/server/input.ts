import "server-only";
import { HttpError } from "./http";

/** Reading what a browser sent. Nothing is trusted to have the right shape or size. */
type Fields = Record<string, unknown>;

export function fieldsOf(value: unknown): Fields {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "Expected an object.");
  return value as Fields;
}

export const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
export const id = (value: unknown) => (typeof value === "string" && /^[\w-]{1,64}$/.test(value) ? value : null);

export function idOf(value: unknown) {
  const known = id(value);
  if (!known) throw new HttpError(400, "That id is not valid.");
  return known;
}

export function date(value: unknown) {
  const at = typeof value === "number" ? new Date(value) : null;
  return at && !Number.isNaN(at.getTime()) ? at : null;
}
