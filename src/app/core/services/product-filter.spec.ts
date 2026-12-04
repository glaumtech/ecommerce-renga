import { Category, Product } from '../models/product.model';
import { filterProducts } from './product.service';

function product(id: number, name: string, category: string, mainCategory: string, price = 10, desc = ''): Product {
  return { id, slug: `p${id}`, name, category, mainCategory, price, rating: 4.5, reviews: 0, image: '', desc };
}

describe('filterProducts', () => {
  const products = [
    product(1, 'Coconut Oil Soap', 'Soap', 'Herbal Beauty', 67),
    product(2, 'Neem Soap', 'Soap', 'Herbal Beauty', 27, 'made with neem'),
    product(3, 'Sembaruthi Shampoo', 'Shampoo', 'Herbal Beauty', 70),
    product(4, 'Brass Lamp', 'Brass Lamp', 'Brassware', 900),
    product(5, 'Hidden Gel', 'Gel', 'Herbal Beauty', 40),
  ];
  const tree: Category[] = [
    { id: 1, name: 'Herbal Beauty', subCategories: [{ id: 11, name: 'Soap' }, { id: 12, name: 'Shampoo' }] },
    { id: 2, name: 'Brassware', subCategories: [{ id: 21, name: 'Brass Lamp' }] },
  ];
  const ids = (list: Product[]) => list.map((p) => p.id);

  it('returns everything for All and no filters', () => {
    expect(filterProducts(products, { category: 'All' }, tree)).toBe(products);
  });

  it('matches a sub-category, ignoring case', () => {
    expect(ids(filterProducts(products, { category: 'soap' }, tree))).toEqual([1, 2]);
  });

  it('matches a main category through its visible sub-categories only', () => {
    expect(ids(filterProducts(products, { category: 'Herbal Beauty' }, tree))).toEqual([1, 2, 3]);
  });

  it('falls back to main category names before the tree has loaded', () => {
    expect(ids(filterProducts(products, { category: 'Brassware' }, []))).toEqual([4]);
  });

  it('searches name and description with the category', () => {
    expect(ids(filterProducts(products, { category: 'Soap', q: 'NEEM' }, tree))).toEqual([2]);
    expect(ids(filterProducts(products, { q: 'lamp' }, tree))).toEqual([4]);
  });

  it('applies a max price', () => {
    expect(ids(filterProducts(products, { maxPrice: 50 }, tree))).toEqual([2, 5]);
  });
});
