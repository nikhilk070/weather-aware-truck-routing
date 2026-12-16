import { describe, expect, it, vi } from "vitest";
import { createTileSession, fetchCopyright, tileUrl } from "./googleTiles";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("Google map tiles", () => {
  it("starts a roadmap session, asking for sharp tiles on high-density screens", async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ session: "abc", expiry: "1" }));
    const tiles = await createTileSession("k 1", true, fetcher);

    expect(tiles).toEqual({ session: "abc", key: "k 1" });
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://tile.googleapis.com/v1/createSession?key=k%201");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toMatchObject({
      mapType: "roadmap",
      scale: "scaleFactor2x",
      highDpi: true,
    });
  });

  it("asks for standard tiles on ordinary screens", async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ session: "abc" }));
    await createTileSession("k", false, fetcher);
    const body = JSON.parse((fetcher.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body).not.toHaveProperty("highDpi");
  });

  it("rejects a refused key or a reply without a session", async () => {
    await expect(createTileSession("bad", false, vi.fn().mockResolvedValue(json({}, 403)))).rejects.toThrow(
      "403",
    );
    await expect(createTileSession("k", false, vi.fn().mockResolvedValue(json({})))).rejects.toThrow(
      "no session",
    );
  });

  it("builds the Leaflet tile template", () => {
    expect(tileUrl({ session: "s/1", key: "k" })).toBe(
      "https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=s%2F1&key=k",
    );
  });

  it("reads the copyright credit for the area on screen", async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ copyright: "Map data ©2026 Google" }));
    const text = await fetchCopyright(
      { session: "s", key: "k" },
      6.4,
      { north: 33.123456, south: 29, east: -94, west: -99 },
      undefined,
      fetcher,
    );
    expect(text).toBe("Map data ©2026 Google");
    const url = new URL(fetcher.mock.calls[0][0] as string);
    expect(url.pathname).toBe("/tile/v1/viewport");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      session: "s",
      zoom: "6",
      north: "33.1235",
      west: "-99.0000",
    });
  });

  it("uses OpenStreetMap when no browser key is configured", async () => {
    // Independent of a developer's own frontend/.env; never print the key.
    vi.stubEnv("VITE_GOOGLE_MAPS_API_KEY", "");
    vi.resetModules();
    try {
      const fresh = await import("./googleTiles");
      expect(fresh.GOOGLE_TILES_KEY === "").toBe(true);
      await expect(fresh.tileSession()).resolves.toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
