import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safe-redirect";

describe("safeNextPath", () => {
  it("keeps same-site paths", () => {
    expect(safeNextPath("/admin")).toBe("/admin");
    expect(safeNextPath("/league/ABC/join?name=Al&ref=x")).toBe(
      "/league/ABC/join?name=Al&ref=x",
    );
  });

  it("falls back when missing", () => {
    expect(safeNextPath(null)).toBe("/admin");
    expect(safeNextPath(undefined, "/start")).toBe("/start");
    expect(safeNextPath("")).toBe("/admin");
  });

  it.each([
    "@evil.example",
    "evil.example",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/%0a/evil.example".replace("%0a", "\n"),
    "/\tevil",
    "javascript:alert(1)",
  ])("rejects %j", (next) => {
    expect(safeNextPath(next)).toBe("/admin");
  });
});
