import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { api, ApiError } from "../api/client";
import type { Category, ProductListItem, SortOption } from "../api/types";
import { CategorySidebar } from "../components/CategorySidebar";
import { ProductGrid } from "../components/ProductGrid";
import { SortDropdown } from "../components/SortDropdown";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import "./CatalogPage.css";

const CATALOG_VIEW_STORAGE_KEY = "catalog-view-state";

interface CatalogViewState {
  selectedCategory: number | null;
  sort: SortOption;
  search: string;
  hideOutOfStock: boolean;
  scrollY: number;
}

function readCatalogViewState(): CatalogViewState | null {
  try {
    const value = window.sessionStorage.getItem(CATALOG_VIEW_STORAGE_KEY);
    if (!value) return null;

    const state: Partial<CatalogViewState> = JSON.parse(value);
    const validSort: SortOption[] = ["default", "price_asc", "price_desc", "new"];

    return {
      selectedCategory:
        state.selectedCategory === null ||
        (typeof state.selectedCategory === "number" && Number.isInteger(state.selectedCategory))
          ? state.selectedCategory
          : null,
      sort: validSort.includes(state.sort as SortOption) ? (state.sort as SortOption) : "default",
      search: typeof state.search === "string" ? state.search : "",
      hideOutOfStock: state.hideOutOfStock === true,
      scrollY: typeof state.scrollY === "number" && Number.isFinite(state.scrollY)
        ? Math.max(0, state.scrollY)
        : 0,
    };
  } catch {
    return null;
  }
}

function saveCatalogViewState(state: CatalogViewState) {
  try {
    window.sessionStorage.setItem(CATALOG_VIEW_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // The catalog should keep working when browser storage is unavailable.
  }
}

export function CatalogPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<ProductListItem[]>([]);
  const [initialViewState] = useState(readCatalogViewState);
  const [selectedCategory, setSelectedCategory] = useState<number | null>(
    () => initialViewState?.selectedCategory ?? null,
  );
  const [sort, setSort] = useState<SortOption>(() => initialViewState?.sort ?? "default");
  const [search, setSearch] = useState(() => initialViewState?.search ?? "");
  const [hideOutOfStock, setHideOutOfStock] = useState(
    () => initialViewState?.hideOutOfStock ?? false,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { addItem } = useCart();
  const { show } = useToast();

  useEffect(() => {
    const savedView = readCatalogViewState();
    saveCatalogViewState({
      selectedCategory,
      sort,
      search,
      hideOutOfStock,
      scrollY: savedView?.scrollY ?? 0,
    });
  }, [selectedCategory, sort, search, hideOutOfStock]);

  useEffect(() => {
    function saveScrollPosition() {
      const savedView = readCatalogViewState();
      saveCatalogViewState({
        selectedCategory: savedView?.selectedCategory ?? null,
        sort: savedView?.sort ?? "default",
        search: savedView?.search ?? "",
        hideOutOfStock: savedView?.hideOutOfStock ?? false,
        scrollY: window.scrollY,
      });
    }

    window.addEventListener("scroll", saveScrollPosition, { passive: true });
    return () => window.removeEventListener("scroll", saveScrollPosition);
  }, []);

  useLayoutEffect(() => {
    if (isLoading) return;
    const savedScrollY = readCatalogViewState()?.scrollY ?? 0;
    window.scrollTo(0, savedScrollY);
  }, [isLoading]);

  useEffect(() => {
    api
      .get<Category[]>("/categories")
      .then(setCategories)
      .catch(() => {
        /* категории не критичны — просто не покажем сайдбар с фильтрами */
      });
  }, []);

  useEffect(() => {
    setIsLoading(true);
    setError(null);

    const params = new URLSearchParams({ limit: "100" });
    if (selectedCategory !== null) params.set("category_id", String(selectedCategory));
    if (search.trim()) params.set("search", search.trim());

    const timeout = setTimeout(() => {
      api
        .get<ProductListItem[]>(`/products?${params.toString()}`)
        .then(setProducts)
        .catch((e) => setError(e instanceof ApiError ? e.message : "Не удалось загрузить каталог"))
        .finally(() => setIsLoading(false));
    }, 250);

    return () => clearTimeout(timeout);
  }, [selectedCategory, search]);

  const sortedProducts = useMemo(() => {
    const list = hideOutOfStock ? products.filter((p) => p.stock > 0) : [...products];

    function compareByMode(a: ProductListItem, b: ProductListItem): number {
      switch (sort) {
        case "price_asc":
          return Number(a.price) - Number(b.price);
        case "price_desc":
          return Number(b.price) - Number(a.price);
        case "new":
          return Number(b.is_new) - Number(a.is_new);
        default:
          return 0;
      }
    }

    // Товары не в наличии всегда уходят в конец списка, независимо от выбранной сортировки.
    return list.sort((a, b) => {
      const aOut = a.stock <= 0 ? 1 : 0;
      const bOut = b.stock <= 0 ? 1 : 0;
      if (aOut !== bOut) return aOut - bOut;
      return compareByMode(a, b);
    });
  }, [products, sort, hideOutOfStock]);

  function handleAddToCart(product: ProductListItem, quantity: number) {
    addItem(product, quantity);
    show(`«${product.name}» добавлено в корзину`);
  }

  return (
    <div className="catalog-page">
      <div className="catalog-hero">
        <div className="container">
          <h1>Каталог</h1>
          <p>Опт для постоянных клиентов — цены и остатки видны только вам</p>
        </div>
      </div>

      <div className="container catalog-layout">
        <CategorySidebar
          categories={categories}
          selectedId={selectedCategory}
          onSelect={setSelectedCategory}
        />

        <div className="catalog-content">
          <div className="catalog-content__toolbar">
            <input
              type="search"
              className="catalog-content__search"
              placeholder="Поиск по названию товара"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <SortDropdown value={sort} onChange={setSort} />
            <label className="toggle-switch">
              <input
                type="checkbox"
                checked={hideOutOfStock}
                onChange={(e) => setHideOutOfStock(e.target.checked)}
              />
              <span className="toggle-switch__track">
                <span className="toggle-switch__thumb" />
              </span>
              <span className="toggle-switch__label">Только в наличии</span>
            </label>
          </div>

          {error && <p className="catalog-content__error">{error}</p>}

          {isLoading ? (
            <p className="catalog-content__loading">Загрузка...</p>
          ) : (
            <ProductGrid
              products={sortedProducts}
              onAddToCart={handleAddToCart}
              emptyMessage={
                hideOutOfStock && products.length > 0
                  ? "Все товары по этому фильтру сейчас отсутствуют на складе."
                  : undefined
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}
