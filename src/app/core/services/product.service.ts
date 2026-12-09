import { HttpClient, HttpParams } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { ApplicationRef, Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, of, shareReplay } from 'rxjs';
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

/** Refetch the catalogue in the background when it is older than this. */
const CATALOG_MAX_AGE_MS = 5 * 60 * 1000;

/**
 * Storefront products.
 *
 * The whole published catalogue is fetched once (a few hundred items) and kept in memory. Category,
 * search and price filters run in the browser against that list, so changing a filter is instant and
 * needs no network round-trip. The list is refreshed in the background once the app is running (so a
 * prerendered page never keeps showing build-time prices) and whenever it is older than five minutes.
 */
@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly http = inject(HttpClient);
  private readonly appRef = inject(ApplicationRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly storeUrl = `${environment.apiUrl}/api/store`;

  /** Every published product, or null until the first response arrives. */
  private readonly catalog = signal<Product[] | null>(null);
  private readonly filters = signal<ProductFilters>({});
  private catalogFetchedAt = 0;
  private catalogRequest: Observable<Product[] | null> | null = null;
  private revalidateAfterStable = false;

  readonly categories = signal<Category[]>([]);
  readonly error = signal<string | null>(null);
  private readonly fetching = signal(false);

  /** True only while there is nothing to show yet; background refreshes keep the current list. */
  readonly loading = computed(() => this.catalog() === null && this.fetching());

  /** Products matching the current filters (see {@link loadProducts}). */
  readonly products = computed(() => {
    const catalog = this.catalog();
    if (!catalog) {
      return [] as Product[];
    }
    return filterProducts(catalog, this.filters(), this.categories());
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

  /** Applies filters to the cached catalogue, fetching it first if needed. Instant once loaded. */
  loadProducts(filters: ProductFilters = {}): void {
    this.filters.set({ ...filters });
    this.ensureCatalog();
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
        this.fetching.set(false);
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
        if (this.catalog() === null) {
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
