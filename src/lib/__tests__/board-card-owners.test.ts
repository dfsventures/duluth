import { describe, it, expect, vi } from "vitest";
import { setCardOwnersIn } from "@/lib/board-server";

vi.mock("@/lib/db", () => ({ db: {} }));

function makeTx() {
  return {
    boardCardOwner: { deleteMany: vi.fn(), createMany: vi.fn() },
    boardCard: {
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
    },
  };
}
type Tx = Parameters<typeof setCardOwnersIn>[0];
type UpdateArg = { where: { id: string }; data: Record<string, unknown> };

describe("setCardOwnersIn (Part 38)", () => {
  it("deletes only owners not in the new set and inserts with skipDuplicates", async () => {
    const tx = makeTx();
    await setCardOwnersIn(tx as unknown as Tx, "c1", ["a", "b"], { a: "Janey" }, []);
    expect(tx.boardCardOwner.deleteMany).toHaveBeenCalledWith({ where: { cardId: "c1", personId: { notIn: ["a", "b"] } } });
    expect(tx.boardCardOwner.createMany).toHaveBeenCalledWith({
      data: [
        { cardId: "c1", personId: "a", rawName: "Janey" },
        { cardId: "c1", personId: "b", rawName: null },
      ],
      skipDuplicates: true,
    });
  });

  it("writes the unmatched names when given, and never the dropped single-owner columns (WS118)", async () => {
    const tx = makeTx();
    await setCardOwnersIn(tx as unknown as Tx, "c1", ["a", "b"], { a: "Janey" }, ["Ghost"]);
    const arg = tx.boardCard.update.mock.calls[0][0] as UpdateArg;
    expect(arg.where).toEqual({ id: "c1" });
    expect(arg.data.unmatchedOwnerNames).toEqual(["Ghost"]);
    expect(arg.data.updatedAt).toBeInstanceOf(Date);
    expect(arg.data).not.toHaveProperty("ownerId");
    expect(arg.data).not.toHaveProperty("rawOwnerName");
    expect(tx.boardCard.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it("an empty set deletes all owners and skips the insert", async () => {
    const tx = makeTx();
    await setCardOwnersIn(tx as unknown as Tx, "c1", [], {}, []);
    expect(tx.boardCardOwner.deleteMany).toHaveBeenCalledWith({ where: { cardId: "c1", personId: { notIn: [] } } });
    expect(tx.boardCardOwner.createMany).not.toHaveBeenCalled();
    expect((tx.boardCard.update.mock.calls[0][0] as UpdateArg).data.unmatchedOwnerNames).toEqual([]);
  });

  it("with unmatched undefined, leaves the names alone but still touches updatedAt", async () => {
    const tx = makeTx();
    await setCardOwnersIn(tx as unknown as Tx, "c1", [], {});
    const arg = tx.boardCard.update.mock.calls[0][0] as UpdateArg;
    expect(Object.keys(arg.data)).toEqual(["updatedAt"]);
    expect(tx.boardCard.findUniqueOrThrow).not.toHaveBeenCalled();
  });
});
