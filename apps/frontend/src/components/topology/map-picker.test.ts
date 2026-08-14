import { describe, expect, it } from "vitest";
import { DEFAULT_MAP_CENTER, validCoordinates } from "./coordinates";
describe("MapPicker coordinate rules",()=>{
  it("accepts map-selected valid coordinates",()=>expect(validCoordinates({latitude:-6.9147,longitude:107.6098})).toBe(true));
  it("rejects invalid coordinates",()=>expect(validCoordinates({latitude:91,longitude:181})).toBe(false));
  it("requires a map-selected coordinate before save",()=>expect(validCoordinates({})).toBe(false));
  it("accepts dragged marker coordinates",()=>expect(validCoordinates({latitude:-7.79558,longitude:110.36949})).toBe(true));
  it("keeps selected coordinates inside the read-only display range",()=>expect(validCoordinates({latitude:-7.801389,longitude:110.364722})).toBe(true));
  it("provides a non-blocking default center",()=>expect(DEFAULT_MAP_CENTER).toEqual([-6.9147,107.6098]));
});
