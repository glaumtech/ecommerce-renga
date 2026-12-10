import { HttpClient, HttpParams } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { ApplicationRef, Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { Observable, Subscription, catchError, finalize, map, of, shareReplay } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ALL_CATEGORY, Category, Product, ProductVariant } from '../models/product.model';
import { toUserFriendlyErrorMessage } from '../utils/api-error.util';
import { resolveProductImageUrl } from '../utils/product-image.util';
import { resolveCategoryImageUrl } from '../utils/category-image.util';

const PRODUCTS_LOAD_ERROR =
  'We could not find any products right now. Please try again in a moment.';
const PRODUCT_NOT_FOUND = 'Product not found';

interface StoreProductDto {
  id: number;
  slug?: string;
  name: string;
  description?: string;
  price: number;
  mrp?: number | string | null;
  category?: string;
  mainCategory?: string;
  brand?: string;
  qty?: number;
  image?: string;
  media?: StoreProductMediaDto[];
  rating?: number;
  reviews?: number;
  seoTitle?: string;
  seoDescription?: string;
  seoRobots?: string;
  ogImage?: string;
  canonicalUrl?: string;
  googleProductCategory?: string;
  gtin?: string;
  itemCondition?: string;
  variants?: StoreProductVariantDto[];
}

interface StoreProductVariantDto {
  id: number;
  label?: string;
  name?: string | null;
  unitType?: string | null;
  price: number | string;
  mrp?: number | string | null;
  inStock?: boolean;
  maxQuantity?: number;
}

interface StoreProductMediaDto {
  id: number;
  url: string;
  mediaType?: string;
  primary?: boolean;
  sortOrder?: number;
}

interface StoreCategoryDto {
  id: number;
  name: string;
  description?: string;
  imageUrl?: string;
  subCategories?: StoreCategoryDto[];
}

export interface ProductFilters {
  category?: string;
  q?: string;
  maxPrice?: number;
}

export type ProductSortOption = 'name' | 'price';

/** How many products the first (fast) request asks for; the rest come from a parallel request. */
export const FIRST_PAGE_SIZE = 10;

/** Result of a split load for one set of filters and sort, used until the full catalogue is cached. */
interface PartialList {
  key: string;
  products: Product[];
  /** False while the "rest" request is still on its way. */
  complete: boolean;
  /** The "rest" request failed: only the first products are shown. */
  failed: boolean;
}

/** Refetch the catalogue in the background when it is older than this. */
const CATALOG_MAX_AGE_MS = 5 * 60 * 1000;

/**
 * Storefront products.
 *
 * The whole published catalogue is cached in memory once it has been fetched. From then on category,
 * search and sort run in the browser against that list, so changing a filter is instant and needs no
 * network round-trip. The list is refreshed in the background once the app is running (so a
 * prerendered page never keeps showing build-time prices) and whenever it is older than five minutes.
 *
 * Until the catalogue is cached, a request for products is split in two requests sent at the same
 * time, both with the current filters and sort: the first {@link FIRST_PAGE_SIZE} products, and
 * everything after them. The first products show as soon as they arrive; the rest are appended below
 * them when they land (the backend sorts both the same way, so the first ones never move). When the
 * filters are empty, the combined result becomes the cached catalogue.
 */
@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly http = inject(HttpClient);
  private readonly appRef = inject(ApplicationRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly storeUrl = `${environment.apiUrl}/api/store`;

  /** Every published product, or null until the full list has been fetched. */
  private readonly catalog = signal<Product[] | null>(null);
  private readonly filters = signal<ProductFilters>({});
  private readonly sort = signal<ProductSortOption>('name');
  private catalogFetchedAt = 0;
  private catalogRequest: Observable<Product[] | null> | null = null;
  private revalidateAfterStable = false;

  /** The split load for the current filters while the catalogue is not cached yet. */
  private readonly partial = signal<PartialList | null>(null);
  private partialFetchedAt = 0;
  private splitSubscriptions: Subscription[] = [];
  private splitKey: string | null = null;

  readonly categories = signal<Category[]>([]);
  readonly error = signal<string | null>(null);
  private readonly fetching = signal(false);

  /** The split-load result for the current filters and sort, if any. */
  private readonly currentPartial = computed(() => {
    const partial = this.partial();
    return partial && partial.key === listKey(this.filters(), this.sort()) ? partial : null;
  });

  /** True only while there is nothing to show yet; background refreshes keep the current list. */
  readonly loading = computed(
    () => this.catalog() === null && this.currentPartial() === null && this.fetching()
  );

  /** True while the first products are showing and the rest are still loading. */
  readonly loadingMore = computed(() => {
    const partial = this.currentPartial();
    return this.catalog() === null && !!partial && !partial.complete;
  });

  /** True when the first products are showing but the rest could not be loaded. */
  readonly loadMoreFailed = computed(() => {
    const partial = this.currentPartial();
    return this.catalog() === null && !!partial && partial.failed;
  });

  /** Products matching the current filters (see {@link loadProducts}). */
  readonly products = computed(() => {
    const catalog = this.catalog();
    if (catalog) {
      return filterProducts(catalog, this.filters(), this.categories());
    }
    return this.currentPartial()?.products ?? ([] as Product[]);
  });

  readonly selectedProduct = signal<Product | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal<string | null>(null);
  readonly similarProducts = signal<Product[]>([]);

  constructor() {
    if (this.isBrowser) {
      // During hydration the first catalogue response can come from the SSR/prerender transfer
      // cache. Once the app is stable, fetch it again so prices and stock are current.
      this.appRef.whenStable().then(() => {
        if (this.revalidateAfterStable) {
          this.refreshCatalog();
        }
      });
    }
  }

  /**
   * Shows the products for these filters and sort. Instant once the catalogue is cached; before
   * that, the first products load first and the rest are appended (see the class comment).
   */
  loadProducts(filters: ProductFilters = {}, sort: ProductSortOption = this.sort()): void {
    this.filters.set({ ...filters });
    this.sort.set(sort);

    if (this.catalog() !== null) {
      this.ensureCatalog();
      return;
    }

    const key = listKey(filters, sort);
    const partial = this.partial();
    const partialFresh = Date.now() - this.partialFetchedAt <= CATALOG_MAX_AGE_MS;
    if (this.splitKey === key || (partial?.key === key && partial.complete && !partial.failed && partialFresh)) {
      return;
    }
    this.splitLoad(filters, sort, key);
  }

  /** Fetches the catalogue unless a fresh copy is already in memory or on its way. */
  ensureCatalog(): void {
    if (this.catalogRequest) {
      return;
    }
    const stale = Date.now() - this.catalogFetchedAt > CATALOG_MAX_AGE_MS;
    if (this.catalog() === null || stale || this.error()) {
      this.refreshCatalog();
    }
  }

  /**
   * Sends "first {@link FIRST_PAGE_SIZE}" and "the rest" at the same time for one filter and sort.
   * A newer call cancels the requests of an older one, so quick filter changes never mix lists.
   */
  private splitLoad(filters: ProductFilters, sort: ProductSortOption, key: string): void {
    this.cancelSplitLoad();
    if (this.isBrowser && !this.catalogFetchedAt) {
      this.revalidateAfterStable = true;
    }
    this.splitKey = key;
    this.fetching.set(true);
    this.error.set(null);

    const base = listParams(filters, sort);
    let first: Product[] | null = null;
    let rest: Product[] | null = null;
    let restFailed = false;

    const finish = (complete: boolean) => {
      if (this.splitKey !== key) {
        return;
      }
      const products = mergeById(first ?? [], complete && !restFailed ? rest ?? [] : []);
      this.partial.set({ key, products, complete, failed: complete && restFailed });
      if (complete) {
        this.partialFetchedAt = Date.now();
        this.splitKey = null;
        this.fetching.set(false);
        this.cancelSplitLoad();
        if (!restFailed && isUnfiltered(filters)) {
          this.catalog.set(products);
          this.catalogFetchedAt = Date.now();
        }
      }
    };

    const firstSub = this.http
      .get<StoreProductDto[]>(`${this.storeUrl}/products`, {
        params: base.set('limit', FIRST_PAGE_SIZE),
      })
      .pipe(map((items) => items.map((item) => this.mapProduct(item))))
      .subscribe({
        next: (products) => {
          first = products;
          if (products.length !== FIRST_PAGE_SIZE) {
            // Fewer than a page: nothing comes after it. More than a page: an older backend ignored
            // limit/offset and sent the whole list. Either way the list is complete.
            rest = [];
            restFailed = false;
            finish(true);
            return;
          }
          finish(rest !== null || restFailed);
        },
        error: (err) => {
          if (this.splitKey !== key) {
            return;
          }
          this.splitKey = null;
          this.fetching.set(false);
          this.cancelSplitLoad();
          if (this.catalog() === null) {
            this.error.set(toUserFriendlyErrorMessage(err, PRODUCTS_LOAD_ERROR));
          }
        },
      });

    const restSub = this.http
      .get<StoreProductDto[]>(`${this.storeUrl}/products`, {
        params: base.set('offset', FIRST_PAGE_SIZE),
      })
      .pipe(map((items) => items.map((item) => this.mapProduct(item))))
      .subscribe({
        next: (products) => {
          rest = products;
          if (first !== null) {
            finish(true);
          }
        },
        error: () => {
          restFailed = true;
          if (first !== null) {
            finish(true);
          }
        },
      });

    this.splitSubscriptions = [firstSub, restSub];
  }

  private cancelSplitLoad(): void {
    const subs = this.splitSubscriptions;
    this.splitSubscriptions = [];
    subs.forEach((sub) => sub.unsubscribe());
  }

  private refreshCatalog(): void {
    if (this.catalogRequest) {
      return;
    }
    if (this.isBrowser && !this.catalogFetchedAt) {
      this.revalidateAfterStable = true;
    }

    this.fetching.set(true);
    const request = this.fetchProductList().pipe(
      finalize(() => {
        this.fetching.set(this.splitKey !== null);
        this.catalogRequest = null;
      }),
      shareReplay(1)
    );
    this.catalogRequest = request;
    request.subscribe((products) => {
      if (products) {
        this.catalog.set(products);
        this.catalogFetchedAt = Date.now();
        this.error.set(null);
      }
    });
  }

  private fetchProductList(): Observable<Product[] | null> {
    return this.http.get<StoreProductDto[]>(`${this.storeUrl}/products`).pipe(
      map((items) => items.map((item) => this.mapProduct(item))),
      catchError((err) => {
        // Keep showing the last good list if a background refresh fails.
        if (this.catalog() === null && this.currentPartial() === null) {
          this.error.set(toUserFriendlyErrorMessage(err, PRODUCTS_LOAD_ERROR));
        }
        return of(null);
      })
    );
  }

  loadCategories(): void {
    this.http
      .get<StoreCategoryDto[]>(`${this.storeUrl}/categories`)
      .pipe(catchError(() => of([] as StoreCategoryDto[])))
      .subscribe((categories) => this.categories.set(categories.map((c) => this.mapCategory(c))));
  }

  fetchProductBySlug(slug: string) {
    return this.http
      .get<StoreProductDto>(`${this.storeUrl}/products/by-slug/${encodeURIComponent(slug)}`)
      .pipe(map((dto) => this.mapProduct(dto)));
  }

  loadProductBySlug(slug: string, onLoaded?: (product: Product | null) => void): void {
    this.detailLoading.set(true);
    this.detailError.set(null);
    this.selectedProduct.set(null);
    this.similarProducts.set([]);

    this.fetchProductBySlug(slug)
      .pipe(
        catchError(() => {
          this.detailError.set(PRODUCT_NOT_FOUND);
          return of(null);
        }),
        finalize(() => this.detailLoading.set(false))
      )
      .subscribe((product) => {
        if (product) {
          this.selectedProduct.set(product);
          this.loadSimilarProducts(product.category, product.slug);
        }
        onLoaded?.(product);
      });
  }

  loadSimilarProducts(category: string, excludeSlug: string): void {
    const pickSimilar = (products: Product[]) =>
      filterProducts(products, { category }, this.categories())
        .filter((p) => p.slug !== excludeSlug)
        .slice(0, 6);

    const catalog = this.catalog();
    if (catalog) {
      this.similarProducts.set(pickSimilar(catalog));
      return;
    }

    const params = new HttpParams().set('category', category);
    this.http
      .get<StoreProductDto[]>(`${this.storeUrl}/products`, { params })
      .pipe(
        map((items) => pickSimilar(items.map((item) => this.mapProduct(item)))),
        catchError(() => of([] as Product[]))
      )
      .subscribe((products) => this.similarProducts.set(products));
  }

  clearSelectedProduct(): void {
    this.selectedProduct.set(null);
    this.detailError.set(null);
    this.detailLoading.set(false);
    this.similarProducts.set([]);
  }

  private mapCategory(dto: StoreCategoryDto): Category {
    return {
      id: dto.id,
      name: dto.name,
      description: dto.description,
      imageUrl: resolveCategoryImageUrl(dto.imageUrl),
      subCategories: (dto.subCategories ?? []).map((sub) => ({
        id: sub.id,
        name: sub.name,
        description: sub.description,
      })),
    };
  }

  private mapProduct(dto: StoreProductDto): Product {
    return {
      id: dto.id,
      slug: dto.slug || '',
      name: dto.name,
      price: Number(dto.price),
      mrp: dto.mrp != null ? Number(dto.mrp) : undefined,
      category: dto.category || 'Uncategorized',
      mainCategory: dto.mainCategory,
      rating: dto.rating ?? 4.5,
      reviews: dto.reviews ?? 0,
      image: resolveProductImageUrl(dto.image),
      media: (dto.media ?? []).map((item) => ({
        id: item.id,
        url: resolveProductImageUrl(item.url),
        mediaType: item.mediaType === 'video' ? 'video' : 'image',
        primary: item.primary,
        sortOrder: item.sortOrder,
      })),
      desc: dto.description || '',
      brand: dto.brand,
      qty: dto.qty,
      seoTitle: dto.seoTitle,
      seoDescription: dto.seoDescription,
      seoRobots: dto.seoRobots,
      ogImage: dto.ogImage ? resolveProductImageUrl(dto.ogImage) : undefined,
      canonicalUrl: dto.canonicalUrl,
      googleProductCategory: dto.googleProductCategory,
      gtin: dto.gtin,
      itemCondition: dto.itemCondition,
      variants: (dto.variants ?? [])
        .map((v): ProductVariant => ({
          id: v.id,
          label: v.label || '',
          name: v.name || undefined,
          unitType: v.unitType || undefined,
          price: Number(v.price),
          mrp: v.mrp != null ? Number(v.mrp) : undefined,
          inStock: v.inStock,
          maxQuantity: v.maxQuantity,
        }))
        .filter((v) => v.price > 0),
    };
  }
}

/**
 * Same rules as the backend's /api/store/products filters: a main category matches the products of
 * its storefront-visible sub-categories, a sub-category matches its own products, and the search text
 * matches the name or description.
 */
export function filterProducts(
  products: Product[],
  filters: ProductFilters,
  categoryTree: Category[]
): Product[] {
  const category = filters.category?.trim().toLowerCase();
  const q = filters.q?.trim().toLowerCase();
  const maxPrice = filters.maxPrice;

  let categoryNames: Set<string> | null = null;
  let matchMainCategory = false;
  if (category && category !== ALL_CATEGORY.toLowerCase()) {
    const main = categoryTree.find((c) => c.name.toLowerCase() === category);
    if (main) {
      categoryNames = new Set((main.subCategories ?? []).map((sub) => sub.name.toLowerCase()));
    } else if (categoryTree.length > 0) {
      categoryNames = new Set([category]);
    } else {
      // Category tree not loaded yet: match on the product's own category or main category.
      categoryNames = new Set([category]);
      matchMainCategory = true;
    }
  }

  if (!categoryNames && !q && maxPrice == null) {
    return products;
  }

  return products.filter((p) => {
    if (categoryNames) {
      const inCategory =
        categoryNames.has(p.category.toLowerCase()) ||
        (matchMainCategory && !!p.mainCategory && categoryNames.has(p.mainCategory.toLowerCase()));
      if (!inCategory) {
        return false;
      }
    }
    if (q && !p.name.toLowerCase().includes(q) && !p.desc.toLowerCase().includes(q)) {
      return false;
    }
    return maxPrice == null || p.price <= maxPrice;
  });
}

/** Products sorted the way the backend sorts /api/store/products, so split loads append cleanly. */
export function sortProducts(products: Product[], sortBy: ProductSortOption): Product[] {
  const byName = (a: Product, b: Product) => {
    const an = (a.name ?? '').toLowerCase();
    const bn = (b.name ?? '').toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : 0;
  };
  const byId = (a: Product, b: Product) => a.id - b.id;
  const copy = [...products];
  if (sortBy === 'price') {
    return copy.sort((a, b) => a.price - b.price || byName(a, b) || byId(a, b));
  }
  return copy.sort((a, b) => byName(a, b) || byId(a, b));
}

function isUnfiltered(filters: ProductFilters): boolean {
  const category = filters.category?.trim();
  return (
    (!category || category.toLowerCase() === ALL_CATEGORY.toLowerCase()) &&
    !filters.q?.trim() &&
    filters.maxPrice == null
  );
}

function listParams(filters: ProductFilters, sort: ProductSortOption): HttpParams {
  let params = new HttpParams().set('sort', sort);
  const category = filters.category?.trim();
  if (category && category.toLowerCase() !== ALL_CATEGORY.toLowerCase()) {
    params = params.set('category', category);
  }
  const q = filters.q?.trim();
  if (q) {
    params = params.set('q', q);
  }
  if (filters.maxPrice != null) {
    params = params.set('maxPrice', filters.maxPrice);
  }
  return params;
}

function listKey(filters: ProductFilters, sort: ProductSortOption): string {
  return listParams(filters, sort).toString();
}

/** first + rest, dropping any product of rest already in first. */
function mergeById(first: Product[], rest: Product[]): Product[] {
  if (rest.length === 0) {
    return first;
  }
  const seen = new Set(first.map((p) => p.id));
  return [...first, ...rest.filter((p) => !seen.has(p.id))];
}
