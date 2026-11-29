import { describe, expect, it } from "vitest";
import { checkSvg, detectImageType, MAX_ASSET_BYTES, validateAsset } from "./validate";

const bytes = (s: string) => new TextEncoder().encode(s);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const WEBP = bytes("RIFF\u0000\u0000\u0000\u0000WEBPVP8 ");
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"/></defs><rect fill="url(#g)" width="10" height="10"/><use href="#g"/></svg>`;

describe("detecting the image type from its bytes", () => {
  it("knows PNG, WebP and SVG (with or without an XML declaration, comment or doctype)", () => {
    expect(detectImageType(PNG)).toBe("image/png");
    expect(detectImageType(WEBP)).toBe("image/webp");
    expect(detectImageType(bytes(SVG))).toBe("image/svg+xml");
    expect(detectImageType(bytes(`﻿<?xml version="1.0"?>\n<!-- logo -->\n<!DOCTYPE svg PUBLIC "x" "y">\n${SVG}`))).toBe("image/svg+xml");
  });

  it("refuses anything else, whatever its name says", () => {
    expect(detectImageType(bytes("GIF89a"))).toBeNull();
    expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBeNull(); // JPEG
    expect(detectImageType(bytes("<html><svg></svg></html>"))).toBeNull();
    expect(detectImageType(bytes("not an image"))).toBeNull();
  });
});

describe("SVG checks", () => {
  it("accepts a plain drawing with internal references and inline raster images", () => {
    expect(checkSvg(SVG)).toEqual([]);
    expect(checkSvg('<svg><image href="data:image/png;base64,AAAA"/></svg>')).toEqual([]);
  });

  it("refuses scripts, handlers, embedded HTML, entities and outside links", () => {
    expect(checkSvg("<svg><script>alert(1)</script></svg>")).toEqual(["scripts"]);
    expect(checkSvg('<svg onload="x()"></svg>')).toEqual(["event handlers (onload and the like)"]);
    expect(checkSvg("<svg><foreignObject><div/></foreignObject></svg>")).toEqual(["embedded HTML"]);
    expect(checkSvg('<!DOCTYPE svg [<!ENTITY x "y">]><svg/>')).toEqual(["XML entities"]);
    expect(checkSvg('<svg><a href="javascript:x()"/></svg>')).toContain("javascript: links");
    expect(checkSvg('<svg><image href="https://example.org/a.png"/></svg>')).toEqual(["links to other files"]);
    expect(checkSvg('<svg><use xlink:href="other.svg#a"/></svg>')).toEqual(["links to other files"]);
    expect(checkSvg('<svg><rect style="fill:url(https://example.org/x)"/></svg>')).toEqual(["links to other files"]);
    expect(checkSvg("<svg><style>@import 'x.css';</style></svg>")).toEqual(["links to other files"]);
  });
});

describe("validating an upload", () => {
  it("returns the type for a good image", () => {
    expect(validateAsset(PNG)).toEqual({ ok: true, contentType: "image/png" });
    expect(validateAsset(bytes(SVG))).toEqual({ ok: true, contentType: "image/svg+xml" });
  });

  it("refuses empty, oversized, unknown and unsafe files with a reason", () => {
    expect(validateAsset(new Uint8Array())).toEqual({ ok: false, message: "Choose an image file." });
    const big = new Uint8Array(MAX_ASSET_BYTES + 1);
    big.set(PNG);
    expect(validateAsset(big)).toMatchObject({ ok: false, message: expect.stringContaining("larger than 1 MB") });
    expect(validateAsset(bytes("GIF89a"))).toEqual({ ok: false, message: "Use a PNG, WebP or SVG image." });
    expect(validateAsset(bytes("<svg><script/></svg>"))).toEqual({ ok: false, message: "This SVG has scripts. Save it as a plain drawing, or use PNG." });
  });
});
