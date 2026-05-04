import type { Logger, ShopifyCreds } from "./types";
import { consoleLogger } from "./types";

// ═══════════════════════════════════════════════════════════════════════════
// SHOPIFY ADMIN API CLIENT (thin wrapper)
// ═══════════════════════════════════════════════════════════════════════════
// Minimal shell. The real executor will extend this with rate-limit backoff,
// bulk-operation polling, and session refresh. For now: Asset + Product +
// Shop + Theme endpoints the remediation library actually touches.
//
// OAuth / access token acquisition is out of scope — that's the executor
// app's job. This client assumes creds are already in hand.
// ═══════════════════════════════════════════════════════════════════════════

export class ShopifyClient {
  private base: string;
  private token: string;
  private log: Logger;

  constructor(creds: ShopifyCreds, log: Logger = consoleLogger) {
    const version = creds.apiVersion || "2024-10";
    this.base = `https://${creds.shopDomain}/admin/api/${version}`;
    this.token = creds.accessToken;
    this.log = log;
  }

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.base}${path}`;
    const res = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": this.token,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(
        `[shopify] ${method} ${path} → ${res.status}: ${txt.slice(0, 200)}`,
      );
    }
    return (await res.json()) as T;
  }

  // ─── Theme + Asset API ───
  async getPublishedThemeId(): Promise<number> {
    type R = { themes: { id: number; role: string }[] };
    const r = await this.request<R>("GET", "/themes.json");
    const pub = r.themes.find((t) => t.role === "main");
    if (!pub) throw new Error("no published theme found");
    return pub.id;
  }

  async getAsset(themeId: number, key: string): Promise<string | null> {
    try {
      type R = { asset: { value?: string } };
      const r = await this.request<R>(
        "GET",
        `/themes/${themeId}/assets.json?asset[key]=${encodeURIComponent(key)}`,
      );
      return r.asset?.value ?? null;
    } catch (err) {
      // Asset API returns 404 when the key doesn't exist — treat as null.
      if (err instanceof Error && err.message.includes("404")) return null;
      throw err;
    }
  }

  async putAsset(themeId: number, key: string, value: string): Promise<void> {
    this.log.info(`PUT asset ${key} (${value.length} bytes)`);
    await this.request("PUT", `/themes/${themeId}/assets.json`, {
      asset: { key, value },
    });
  }

  // ─── Shop / settings ───
  async getShop(): Promise<Record<string, unknown>> {
    type R = { shop: Record<string, unknown> };
    const r = await this.request<R>("GET", "/shop.json");
    return r.shop;
  }

  // ─── Products (bulk) ───
  async getTopProductsBySales(
    limit = 50,
  ): Promise<Array<{ id: number; title: string; body_html: string }>> {
    // Shopify's Admin REST doesn't expose "orders sorted by product" directly.
    // Real executor: use GraphQL with orderBy SALES_TOTAL or the Analytics API.
    // Shim: return most recently updated products so the dry-run is safe.
    type R = {
      products: Array<{ id: number; title: string; body_html: string }>;
    };
    const r = await this.request<R>(
      "GET",
      `/products.json?limit=${limit}&fields=id,title,body_html&order=updated_at desc`,
    );
    return r.products;
  }

  async updateProductBody(
    productId: number,
    bodyHtml: string,
  ): Promise<void> {
    this.log.info(`PUT product ${productId} body_html`);
    await this.request("PUT", `/products/${productId}.json`, {
      product: { id: productId, body_html: bodyHtml },
    });
  }
}

/**
 * Dummy client — used in dry-run mode so the applier can exercise the full
 * code path without any network calls.
 */
export class DryRunShopifyClient extends ShopifyClient {
  constructor() {
    super(
      { shopDomain: "dry-run.myshopify.com", accessToken: "DRY_RUN" },
      consoleLogger,
    );
  }
  async getPublishedThemeId(): Promise<number> {
    return 0;
  }
  async getAsset(): Promise<string | null> {
    return null;
  }
  async putAsset(themeId: number, key: string, value: string): Promise<void> {
    console.log(`[dry-run] would PUT asset ${key} (${value.length} bytes) to theme ${themeId}`);
  }
  async getShop(): Promise<Record<string, unknown>> {
    return { name: "Dry Run Store" };
  }
  async getTopProductsBySales(): Promise<
    Array<{ id: number; title: string; body_html: string }>
  > {
    return [];
  }
  async updateProductBody(productId: number): Promise<void> {
    console.log(`[dry-run] would PUT product ${productId} body_html`);
  }
}
