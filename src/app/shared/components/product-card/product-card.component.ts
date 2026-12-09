import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Product, defaultVariant, variantTitle } from '../../../core/models/product.model';
import { ProductPriceComponent } from '../product-price/product-price.component';
import {
  productThumbnailSrcset,
  productThumbnailUrl,
} from '../../../core/utils/product-image.util';
@Component({
  selector: 'app-product-card',
  imports: [RouterLink, ProductPriceComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-lg border border-slate-100 transition-all duration-300 group flex flex-col h-full">
      <a
        [routerLink]="product().slug ? ['/', product().slug] : ['/shop']"
        class="block no-underline text-inherit hover:no-underline"
      >
        <div class="relative aspect-[4/3] overflow-hidden bg-slate-50">
          <img
            [src]="imageSrc()"
            [attr.srcset]="imageSrcset()"
            sizes="(min-width: 1280px) 300px, (min-width: 640px) 45vw, 100vw"
            [alt]="imageAlt()"
            width="400"
            height="300"
            [attr.loading]="priority() ? 'eager' : 'lazy'"
            [attr.fetchpriority]="priority() ? 'high' : 'auto'"
            decoding="async"
            class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
          @if (product().rating >= 4.8) {
            <span class="absolute top-3 left-3 bg-amber-500 text-white text-[10px] font-bold px-2 py-1 rounded uppercase tracking-wider shadow-sm">Bestseller</span>
          }
        </div>
        <div class="p-5 flex flex-col flex-grow">
          <p class="text-xs text-amber-600 font-semibold mb-1 uppercase tracking-wider">{{ product().category }}</p>
          @if (product().brand) {
            <p class="text-xs text-slate-500 font-medium mb-1">{{ product().brand }}</p>
          }
          <h4 class="my-0 font-semibold text-slate-800 line-clamp-2 leading-tight flex-grow">{{ product().name }}</h4>
        </div>
      </a>
      <div class="px-5 pb-2.5 flex items-center justify-between pt-2 border-t border-slate-50 mt-auto">
 
        <app-product-price [price]="product().price" [mrp]="product().mrp" [unit]="shownUnit()" size="md" />
        <button
          (click)="onAddToCart($event)"
          class="flex items-center justify-center bg-slate-900 hover:bg-amber-600 text-white p-2.5 rounded-lg transition-colors"
          title="Add to cart"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
        </button>
      </div>
    </div>
  `,
})
export class ProductCardComponent {
  readonly product = input.required<Product>();
  /** Set for cards in the first screenful so their images load straight away. */
  readonly priority = input(false);
  readonly addToCart = output<Product>();

  readonly shownUnit = computed(() => {
    const variant = defaultVariant(this.product());
    return variant ? variantTitle(variant) : undefined;
  });

  readonly imageSrc = computed(() => productThumbnailUrl(this.product().image, 400));
  readonly imageSrcset = computed(() => productThumbnailSrcset(this.product().image));

  readonly imageAlt = computed(() => {
    const p = this.product();
    const parts = [p.name];
    if (p.category) {
      parts.push(p.category);
    }
    if (p.brand) {
      parts.push(p.brand);
    }
    return parts.join(' - ');
  });

  onAddToCart(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.addToCart.emit(this.product());
  }
}
