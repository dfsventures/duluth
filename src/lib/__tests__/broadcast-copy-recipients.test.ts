import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Part 50 (WS196): who gets the broadcast team copy. Pure parts plus the one db
// reader with a mocked db. Placeholder addresses only.

const mockUserFindMany = vi.fn();
const mockExtraFindMany = vi.fn();
vi.mock("@/lib/db", () => ({
  db: {
    user: { findMany: (...args: unknown[]) => mockUserFindMany(...args) },
    broadcastCopyRecipient: { findMany: (...args: unknown[]) => mockExtraFindMany(...args) },
  },
}));

import {
  cleanCopyAddress,
  envCopyAddresses,
  mergeCopyRecipients,
  broadcastCopyRecipients,
  MAX_COPY_RECIPIENTS,
} from "@/lib/broadcast-copy-recipients";

const OLD = process.env.BROADCAST_COPY_EMAIL;
beforeEach(() => {
  mockUserFindMany.mockReset();
  mockExtraFindMany.mockReset();
  mockUserFindMany.mockResolvedValue([]);
  mockExtraFindMany.mockResolvedValue([]);
  delete process.env.BROADCAST_COPY_EMAIL;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  if (OLD === undefined) delete process.env.BROADCAST_COPY_EMAIL;
  else process.env.BROADCAST_COPY_EMAIL = OLD;
  vi.restoreAllMocks();
});

describe("cleanCopyAddress", () => {
  it("trims and lower-cases", () => {
    expect(cleanCopyAddress("  Sam@Example.com ")).toBe("sam@example.com");
  });

  it("refuses things that are not an address", () => {
    for (const bad of ["name@", "a b@example.com", "sam@example", "", "   ", "@example.com", "sam@@example.com", "<sam@example.com>"]) {
      expect(cleanCopyAddress(bad), bad).toBeNull();
    }
    expect(cleanCopyAddress(undefined)).toBeNull();
    expect(cleanCopyAddress(42)).toBeNull();
  });

  it("refuses more than 254 characters", () => {
    const local = "a".repeat(254 - "@example.com".length);
    expect(cleanCopyAddress(`${local}@example.com`)).toHaveLength(254);
    expect(cleanCopyAddress(`a${local}@example.com`)).toBeNull();
  });
});

describe("envCopyAddresses", () => {
  it("unset or empty gives no addresses", () => {
    expect(envCopyAddresses(undefined)).toEqual([]);
    expect(envCopyAddresses("")).toEqual([]);
    expect(envCopyAddresses("   ")).toEqual([]);
  });

  it("one address, as today", () => {
    expect(envCopyAddresses(" Inbox@Example.com ")).toEqual(["inbox@example.com"]);
  });

  it("splits on commas and semicolons", () => {
    expect(envCopyAddresses("a@example.com, b@example.com;c@example.com")).toEqual([
      "a@example.com",
      "b@example.com",
      "c@example.com",
    ]);
  });

  it("skips a bad part and logs without the value", () => {
    const err = vi.mocked(console.error);
    expect(envCopyAddresses("a@example.com, not-an-address,, b@example.com")).toEqual(["a@example.com", "b@example.com"]);
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0][0])).not.toContain("not-an-address");
  });

  it("reads BROADCAST_COPY_EMAIL by default", () => {
    process.env.BROADCAST_COPY_EMAIL = "inbox@example.com";
    expect(envCopyAddresses()).toEqual(["inbox@example.com"]);
  });
});

describe("mergeCopyRecipients", () => {
  it("removes duplicates across admins, extras and the setting, ignoring case and spaces", () => {
    expect(
      mergeCopyRecipients(["Sam@Example.com ", "jo@example.com"], ["sam@example.com", "x@example.com"], ["JO@example.com", "x@example.com", "env@example.com"])
    ).toEqual(["sam@example.com", "jo@example.com", "x@example.com", "env@example.com"]);
  });

  it("keeps admins first, then extras, then the setting", () => {
    expect(mergeCopyRecipients(["b@example.com"], ["c@example.com"], ["a@example.com"])).toEqual([
      "b@example.com",
      "c@example.com",
      "a@example.com",
    ]);
  });

  it(`caps at ${MAX_COPY_RECIPIENTS}`, () => {
    const many = Array.from({ length: 60 }, (_, i) => `p${i}@example.com`);
    const out = mergeCopyRecipients(many.slice(0, 30), many.slice(30), []);
    expect(out).toHaveLength(MAX_COPY_RECIPIENTS);
    expect(out[0]).toBe("p0@example.com");
    expect(out.at(-1)).toBe("p49@example.com");
  });

  it("empty everywhere gives an empty list", () => {
    expect(mergeCopyRecipients([], [], [])).toEqual([]);
  });
});

describe("broadcastCopyRecipients", () => {
  it("reads ticked, approved admins and the extras", async () => {
    mockUserFindMany.mockResolvedValue([{ email: "Sam@Example.com" }]);
    mockExtraFindMany.mockResolvedValue([{ email: "extra@example.com" }, { email: "sam@example.com" }]);
    process.env.BROADCAST_COPY_EMAIL = "inbox@example.com";
    expect(await broadcastCopyRecipients()).toEqual(["sam@example.com", "extra@example.com", "inbox@example.com"]);
    expect(mockUserFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { roles: { has: "ADMIN" }, status: "APPROVED", receivesBroadcastCopy: true },
      })
    );
    expect(mockExtraFindMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { createdAt: "asc" } }));
  });

  it("nobody ticked, no extras and no setting means no copy", async () => {
    expect(await broadcastCopyRecipients()).toEqual([]);
  });
});
