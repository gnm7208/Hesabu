import { describe, expect, it } from "vitest";
import { formatCentsPlain } from "./money";

describe("formatCentsPlain", () => {
  const plain = (cents: number) => formatCentsPlain(cents).replace(/\u00a0/g, " ");

  it("leaves out cents only when there are none", () => {
    expect(plain(200000)).toBe("Ksh 2,000");
    expect(plain(200050)).toBe("Ksh 2,000.50");
    expect(plain(0)).toBe("Ksh 0");
  });
});
