import * as fc from "fast-check";
import type { HttpMethod, Grant } from "../types.js";

export const methods: HttpMethod[] = ["GET", "POST", "PUT", "DELETE"];

export const grantArb: fc.Arbitrary<Grant> = fc.record({
  method: fc.constantFrom(...methods),
  path: fc.constantFrom("/a", "/a/*", "/b/**", "/x"),
});
