import { expect, test } from "bun:test";
import { bestiary } from "../rules/catalog/bestiary";

test("Bestiary 1–6 base creatures have unique, stable menu keys and complete movement data", () => {
  expect([1, 2, 3, 4, 5, 6].map(book => bestiary.filter(c => c.book === book).length))
    .toEqual([84, 43, 49, 29, 43, 15]);
  expect(new Set(bestiary.map(c => c.name)).size).toBe(263);
  expect(new Set(bestiary.map(c => c.key.toLowerCase())).size).toBe(263);
  expect(bestiary.filter(c => c.name.includes("Swarm") || c.name === "Bokrug")).toEqual([]);
  for (const c of bestiary) {
    expect(c.key).toMatch(/^[a-zA-Z0-9]{3}$/);
    expect(Boolean(c.fly)).toBe(Boolean(c.maneuver));
    expect(c.speed || c.swim).toBeGreaterThan(0);
    if (c.jet !== undefined) expect(c.jet).toBeGreaterThan(0);
  }
  expect(bestiary.find(c => c.key === "Voo")).toMatchObject({ name: "Voonith", swim: 50 });
  expect(bestiary.find(c => c.key === "Dra")).toMatchObject({ name: "Dragonne", maneuver: "poor" });
  expect(bestiary.find(c => c.name === "Giant Squid")?.jet).toBe(260);
});
