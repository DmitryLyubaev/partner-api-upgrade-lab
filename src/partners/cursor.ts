import { readPage, type ImportResult, type Product } from "./http.js";

interface CursorPage {
  items: Product[];
  nextCursor: string | null;
}

export async function importWithCursor(origin: string): Promise<ImportResult> {
  const result: ImportResult = { products: [], requests: [] };
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ pageSize: "2" });
    if (cursor !== null) query.set("cursor", cursor);
    const { body, request } = await readPage<CursorPage>(origin, "/v2/catalogue", query);
    result.products.push(...body.items);
    result.requests.push(request);
    cursor = body.nextCursor;
    if (cursor !== null) {
      if (typeof cursor !== "string" || !cursor.length || seen.has(cursor)) {
        throw new Error("The catalogue returned a missing, invalid or repeated cursor.");
      }
      seen.add(cursor);
    }
  } while (cursor !== null);
  return result;
}
