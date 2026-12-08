import { readPage, type ImportResult, type PageResponse, type Product } from "./http.js";

interface LegacyPage {
  items: Product[];
  nextPage?: number | null;
}

export function getLegacyPage(origin: string, page: number): Promise<PageResponse<LegacyPage>> {
  return readPage<LegacyPage>(origin, "/v1/catalogue", new URLSearchParams({ page: String(page), pageSize: "2" }));
}

export async function importLegacy(origin: string): Promise<ImportResult> {
  const result: ImportResult = { products: [], requests: [] };
  let page: number | null = 1;
  while (page !== null) {
    const { body, request } = await getLegacyPage(origin, page);
    result.products.push(...body.items);
    result.requests.push(request);
    // The installed partner client treats a missing continuation as the end of the catalogue.
    const next = body.nextPage ?? null;
    if (next !== null && (!Number.isSafeInteger(next) || next <= page)) {
      throw new Error("The catalogue did not advance to a later page.");
    }
    page = next;
  }
  return result;
}
