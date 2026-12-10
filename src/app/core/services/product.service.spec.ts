import { HttpClientTestingModule, HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { Product } from '../models/product.model';
import { FIRST_PAGE_SIZE, ProductService, sortProducts } from './product.service';

const PRODUCTS_URL = `${environment.apiUrl}/api/store/products`;

function dtos(fromId: number, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: fromId + i,
    slug: `p-${fromId + i}`,
    name: `Product ${String(fromId + i).padStart(3, '0')}`,
    price: 10 + i,
    category: 'Face Pack',
  }));
}

describe('ProductService split load', () => {
  let service: ProductService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(ProductService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function pendingPair(): { first: TestRequest; rest: TestRequest } {
    const reqs = http.match((r) => r.url === PRODUCTS_URL);
    expect(reqs.length).toBe(2);
    const first = reqs.find((r) => r.request.params.has('limit'))!;
    const rest = reqs.find((r) => r.request.params.has('offset'))!;
    return { first, rest };
  }

  it('sends the first page and the rest in parallel with the filters and sort', () => {
    service.loadProducts({ category: 'Face Pack', q: 'powder' }, 'price');

    const { first, rest } = pendingPair();
    expect(first.request.params.get('limit')).toBe(String(FIRST_PAGE_SIZE));
    expect(rest.request.params.get('offset')).toBe(String(FIRST_PAGE_SIZE));
    for (const req of [first, rest]) {
      expect(req.request.params.get('category')).toBe('Face Pack');
      expect(req.request.params.get('q')).toBe('powder');
      expect(req.request.params.get('sort')).toBe('price');
    }
    first.flush([]);
  });

  it('does not send category=All', () => {
    service.loadProducts({ category: 'All' });
    const { first, rest } = pendingPair();
    expect(first.request.params.has('category')).toBeFalse();
    first.flush(dtos(1, FIRST_PAGE_SIZE));
    rest.flush([]);
  });

  it('shows the first page right away, then appends the rest below it', () => {
    service.loadProducts({});
    const { first, rest } = pendingPair();
    expect(service.loading()).toBeTrue();

    first.flush(dtos(1, FIRST_PAGE_SIZE));
    expect(service.loading()).toBeFalse();
    expect(service.loadingMore()).toBeTrue();
    expect(service.products().map((p) => p.id)).toEqual(dtos(1, 10).map((d) => d.id));

    rest.flush(dtos(11, 5));
    expect(service.loadingMore()).toBeFalse();
    expect(service.products().map((p) => p.id)).toEqual(dtos(1, 15).map((d) => d.id));
  });

  it('waits for the first page when the rest arrives first', () => {
    service.loadProducts({});
    const { first, rest } = pendingPair();

    rest.flush(dtos(11, 5));
    expect(service.products()).toEqual([]);

    first.flush(dtos(1, FIRST_PAGE_SIZE));
    expect(service.products().length).toBe(15);
    expect(service.products()[0].id).toBe(1);
  });

  it('caches the unfiltered result, so later filters need no request', () => {
    service.loadProducts({});
    const { first, rest } = pendingPair();
    first.flush(dtos(1, FIRST_PAGE_SIZE));
    rest.flush(dtos(11, 5));

    service.loadProducts({ q: 'Product 012' });
    http.expectNone((r) => r.url === PRODUCTS_URL);
    expect(service.products().map((p) => p.id)).toEqual([12]);
  });

  it('ignores a late response for a filter the user has left', () => {
    service.loadProducts({ category: 'Soap' });
    const old = pendingPair();

    service.loadProducts({ category: 'Face Pack' });
    expect(old.first.cancelled).toBeTrue();
    expect(old.rest.cancelled).toBeTrue();

    const current = pendingPair();
    current.first.flush(dtos(50, 3));
    expect(service.products().map((p) => p.id)).toEqual([50, 51, 52]);
  });

  it('keeps the first page when the rest fails', () => {
    service.loadProducts({ category: 'Face Pack' });
    const { first, rest } = pendingPair();
    first.flush(dtos(1, FIRST_PAGE_SIZE));
    rest.flush('boom', { status: 500, statusText: 'Server Error' });

    expect(service.products().length).toBe(FIRST_PAGE_SIZE);
    expect(service.loadMoreFailed()).toBeTrue();
    expect(service.error()).toBeNull();
  });

  it('shows the error when the first page fails', () => {
    service.loadProducts({});
    const { first, rest } = pendingPair();
    first.flush('boom', { status: 500, statusText: 'Server Error' });

    expect(rest.cancelled).toBeTrue();
    expect(service.error()).toBeTruthy();
    expect(service.loading()).toBeFalse();
  });

  it('treats an oversized first page (older backend) as the whole list', () => {
    service.loadProducts({});
    const { first, rest } = pendingPair();
    first.flush(dtos(1, 25));

    expect(rest.cancelled).toBeTrue();
    expect(service.loadingMore()).toBeFalse();
    expect(service.products().length).toBe(25);
  });
});

describe('sortProducts', () => {
  const p = (id: number, name: string, price: number) => ({ id, name, price }) as Product;

  it('sorts by name case-insensitively, then id, like the backend', () => {
    const sorted = sortProducts([p(3, 'b', 1), p(2, 'A', 1), p(1, 'a', 1)], 'name');
    expect(sorted.map((x) => x.id)).toEqual([1, 2, 3]);
  });

  it('sorts by price, then name', () => {
    const sorted = sortProducts([p(1, 'z', 5), p(2, 'b', 1), p(3, 'a', 1)], 'price');
    expect(sorted.map((x) => x.id)).toEqual([3, 2, 1]);
  });
});
