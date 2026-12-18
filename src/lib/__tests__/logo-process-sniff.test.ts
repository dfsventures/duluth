import { describe, it, expect, vi, beforeEach } from "vitest";

// The image decoder is mocked: files whose leading bytes are not PNG, JPEG or WebP
// must be refused before the decoder is ever called.
const sharpCalls = vi.hoisted(() => ({ count: 0 }));
vi.mock("sharp", () => {
  const fn = () => {
    sharpCalls.count++;
    throw new Error("decoder should not be reached in this test");
  };
  return { default: fn };
});

import { LogoError, processLogo } from "../logo-process";

const refused = async (buf: Buffer) => {
  const err = await processLogo(buf, "#ffffff").then(
    () => null,
    (e) => e
  );
  expect(err).toBeInstanceOf(LogoError);
  expect((err as Error).message).toBe("Please upload a PNG, JPG, WebP or SVG.");
};

describe("processLogo byte check", () => {
  beforeEach(() => {
    sharpCalls.count = 0;
  });

  it("refuses AVIF bytes without calling the decoder", async () => {
    await refused(Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from("ftypavif"), Buffer.alloc(64)]));
    expect(sharpCalls.count).toBe(0);
  });

  it("refuses GIF bytes without calling the decoder", async () => {
    await refused(Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(64)]));
    expect(sharpCalls.count).toBe(0);
  });

  it("refuses unrecognised bytes without calling the decoder", async () => {
    await refused(Buffer.from("just some text that is not an image"));
    await refused(Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08]));
    expect(sharpCalls.count).toBe(0);
  });

  it("passes PNG, JPEG and WebP headers on to the decoder", async () => {
    const heads = [
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]),
      Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")]),
    ];
    for (const head of heads) {
      // the mocked decoder throws, which processLogo turns into its "couldn't read" message
      await expect(processLogo(head, "#ffffff")).rejects.toThrow(/couldn't read/);
    }
    expect(sharpCalls.count).toBe(3);
  });
});
