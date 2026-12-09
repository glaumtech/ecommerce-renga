import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input, signal } from '@angular/core';
import { ProductVariant, defaultVariant } from '../../core/models/product.model';
import { Router } from '@angular/router';
import { isReservedRoutePath } from '../../core/constants/reserved-routes';
import { CartService } from '../../core/services/cart.service';
import { ProductService } from '../../core/services/product.service';
import { SeoService } from '../../core/services/seo.service';
import { StoreSeoService } from '../../core/services/store-seo.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { ProductBreadcrumbComponent } from './components/product-breadcrumb.component';
import { ProductFaqComponent } from './components/product-faq.component';
import { ProductGalleryComponent } from './components/product-gallery.component';
import { ProductInfoComponent } from './components/product-info.component';
import { ProductTrustBadgesComponent } from './components/product-trust-badges.component';
import { SimilarProductsComponent } from './components/similar-products.component';

const SLUG_PATTERN = /^[a-z0-9_]+$/;

@Component({
  selector: 'app-product-detail',
  imports: [
    LoadingSpinnerComponent,
    EmptyStateComponent,
    ProductBreadcrumbComponent,
    ProductGalleryComponent,
    ProductInfoComponent,
    ProductTrustBadgesComponent,
    ProductFaqComponent,
    SimilarProductsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-detail.component.html',
})
export class ProductDetailComponent implements OnDestroy {
  readonly slug = input.required<string>();

  private readonly productService = inject(ProductService);
  private readonly cartService = inject(CartService);
  private readonly router = inject(Router);
  private readonly seoService = inject(SeoService);
  private readonly storeSeoService = inject(StoreSeoService);

  readonly selectedProduct = this.productService.selectedProduct;
  readonly detailLoading = this.productService.detailLoading;
  readonly detailError = this.productService.detailError;
  readonly similarProducts = this.productService.similarProducts;
  readonly quantity = signal(1);
  private readonly chosenVariantId = signal<number | null>(null);

  /** The variant picked on the page, else the first in stock (the price the shop page showed). */
  readonly selectedVariant = computed<ProductVariant | null>(() => {
    const product = this.selectedProduct();
    if (!product) {
      return null;
    }
    const id = this.chosenVariantId();
    return product.variants?.find((v) => v.id === id) ?? defaultVariant(product);
  });

  constructor() {
    effect(() => {
      const slug = this.slug();
      this.quantity.set(1);
      this.chosenVariantId.set(null);
      if (slug && isReservedRoutePath(slug)) {
        void this.router.navigate(['/', slug]);
        return;
      }
      if (!slug || !SLUG_PATTERN.test(slug)) {
        this.productService.clearSelectedProduct();
        this.productService.detailError.set('not-found');
        return;
      }
      const existing = this.selectedProduct();
      if (existing?.slug === slug) {
        this.seoService.applyProductSeo(existing, this.storeSeoService.settings());
        return;
      }
      this.productService.loadProductBySlug(slug, (product) => {
        if (product) {
          this.seoService.applyProductSeo(product, this.storeSeoService.settings());
        }
      });
    });

  }

  ngOnDestroy(): void {
    this.seoService.clearProductSeo(this.storeSeoService.settings());
    this.productService.clearSelectedProduct();
  }

  incrementQuantity(): void {
    const max = this.selectedVariant()?.maxQuantity;
    this.quantity.update((q) => (max != null && max > 0 ? Math.min(q + 1, max) : q + 1));
  }

  decrementQuantity(): void {
    this.quantity.update((q) => Math.max(1, q - 1));
  }

  addToCart(): void {
    const product = this.selectedProduct();
    if (!product) {
      return;
    }
    this.cartService.addToCart(product, this.quantity(), this.selectedVariant());
  }

  buyNow(): void {
    this.addToCart();
    void this.router.navigate(['/checkout']);
  }

  selectVariant(variant: ProductVariant): void {
    if (variant.inStock === false) {
      return;
    }
    this.chosenVariantId.set(variant.id);
    const max = variant.maxQuantity;
    if (max != null && max > 0) {
      this.quantity.update((q) => Math.min(q, max));
    }
  }

  goToShop(): void {
    void this.router.navigate(['/shop']);
  }
}
