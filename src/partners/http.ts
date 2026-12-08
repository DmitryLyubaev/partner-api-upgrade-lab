export interface Product {
  id: string;
  name: string;
}

export interface ImportResult {
  products: Product[];
  requests: { path: string; status: number }[];
}

export interface PageResponse<T> {
  body: T;
  request: ImportResult["requests"][number];
}

export async function readPage<T>(origin: string, path: string, query: URLSearchParams): Promise<PageResponse<T>> {
  const endpoint = new URL(path, origin);
  endpoint.search = query.toString();
  const response = await fetch(endpoint, { redirect: "error", signal: AbortSignal.timeout(5000) });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`The catalogue request returned HTTP ${response.status}.`);
  }
  return {
    body: await response.json() as T,
    request: { path: endpoint.pathname + endpoint.search, status: response.status },
  };
}
