import { afterEach, describe, expect, it, vi } from "vitest";
import { CLAIMED_TYPE_KEY, getClaimedType, setClaimedType } from "@/lib/claimedType";

function fakeStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("claimed type", () => {
  it("is null on the server", () => {
    expect(getClaimedType()).toBeNull();
    expect(() => setClaimedType("INTJ")).not.toThrow();
  });

  it("round-trips one of the 16 codes and forgets on null", () => {
    const localStorage = fakeStorage();
    vi.stubGlobal("window", { localStorage });
    setClaimedType("intj");
    expect(localStorage.getItem(CLAIMED_TYPE_KEY)).toBe("INTJ");
    expect(getClaimedType()).toBe("INTJ");
    setClaimedType(null);
    expect(getClaimedType()).toBeNull();
  });

  it("ignores anything that isn't a type", () => {
    const localStorage = fakeStorage();
    vi.stubGlobal("window", { localStorage });
    localStorage.setItem(CLAIMED_TYPE_KEY, "ABCD");
    expect(getClaimedType()).toBeNull();
    setClaimedType("XXXX");
    expect(localStorage.getItem(CLAIMED_TYPE_KEY)).toBeNull();
  });

  it("survives blocked storage", () => {
    vi.stubGlobal("window", {
      get localStorage(): Storage {
        throw new Error("SecurityError");
      },
    });
    expect(getClaimedType()).toBeNull();
    expect(() => setClaimedType("INTJ")).not.toThrow();
  });
});
