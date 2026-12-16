import { describe, expect, it } from "vitest";
import { shortPlace } from "./place";

describe("shortPlace", () => {
  it.each([
    ["Fort Worth, Tarrant County, Texas, United States", "Fort Worth, TX"],
    ["Salt Lake City, Salt Lake County, Utah, 84111, United States", "Salt Lake City, UT"],
    ["Washington, District of Columbia, United States", "Washington, DC"],
    ["Fort Worth, TX", "Fort Worth, TX"],
    ["Austin", "Austin"],
    ["Toronto, Golden Horseshoe, Ontario, M5H 2N2, Canada", "Toronto, Ontario"],
    [" Denver ,  Colorado , United States ", "Denver, CO"],
  ])("%s -> %s", (label, expected) => {
    expect(shortPlace(label)).toBe(expected);
  });
});
