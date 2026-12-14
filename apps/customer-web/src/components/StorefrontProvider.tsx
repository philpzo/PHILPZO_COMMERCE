'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  DELIVERY_HUBS,
  type CartItem,
  type DeliveryHub,
  type FulfillmentMode,
  type PublicProductSummary,
} from '../lib/catalog-types';

export type StoreModeFilter = 'ALL' | FulfillmentMode;

export interface SimulatedOrder {
  orderRef: string;
  createdAt: string;
  totalPaise: number;
  quickCount: number;
  marketCount: number;
  paymentMode: string;
  hubLabel: string;
  deliverySlot: string;
  address: string;
}

interface StorefrontContextValue {
  cart: CartItem[];
  cartCount: number;
  cartSubtotalPaise: number;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  selectedHub: DeliveryHub;
  setSelectedHubId: (hubId: string) => void;
  activeMode: StoreModeFilter;
  setActiveMode: (mode: StoreModeFilter) => void;
  addToCart: (item: Omit<CartItem, 'key' | 'quantity'>, openDrawer?: boolean) => void;
  updateQty: (key: string, nextQty: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  getVariantCartQty: (variantId: string) => number;
  wishlistIds: string[];
  toggleWishlist: (productId: string) => void;
  isWishlisted: (productId: string) => boolean;
  compareProducts: PublicProductSummary[];
  toggleCompare: (product: PublicProductSummary) => void;
  isCompared: (productId: string) => boolean;
  clearCompare: () => void;
  compareOpen: boolean;
  setCompareOpen: (open: boolean) => void;
  quickViewProduct: PublicProductSummary | null;
  setQuickViewProduct: (p: PublicProductSummary | null) => void;
  recentProducts: PublicProductSummary[];
  recordProductView: (p: PublicProductSummary) => void;
  simulatedOrders: SimulatedOrder[];
  recordSimulatedOrder: (order: SimulatedOrder) => void;
  deliverySlot: string;
  setDeliverySlot: (slot: string) => void;
}

const StorefrontContext = createContext<StorefrontContextValue | null>(null);

const CART_STORAGE_KEY = 'philpzo_storefront_cart_v1';
const HUB_STORAGE_KEY = 'philpzo_storefront_hub_v1';
const WISHLIST_STORAGE_KEY = 'philpzo_storefront_wishlist_v1';
const COMPARE_STORAGE_KEY = 'philpzo_storefront_compare_v1';
const RECENT_STORAGE_KEY = 'philpzo_storefront_recent_v1';
const ORDERS_STORAGE_KEY = 'philpzo_storefront_orders_v1';
const SLOT_STORAGE_KEY = 'philpzo_storefront_slot_v1';

const DEFAULT_DELIVERY_SLOT = 'Express Now (12 mins)';
const MAX_COMPARE_ITEMS = 3;
const MAX_RECENT_ITEMS = 6;
const MAX_STORED_ORDERS = 25;

function readJsonArray<T>(key: string): T[] | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

function writeJsonValue(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage write issues in restricted contexts
  }
}

export function StorefrontProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedHubId, setSelectedHubIdState] = useState<string>(DELIVERY_HUBS[0]!.id);
  const [activeMode, setActiveMode] = useState<StoreModeFilter>('ALL');
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [compareProducts, setCompareProducts] = useState<PublicProductSummary[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<PublicProductSummary | null>(null);
  const [recentProducts, setRecentProducts] = useState<PublicProductSummary[]>([]);
  const [simulatedOrders, setSimulatedOrders] = useState<SimulatedOrder[]>([]);
  const [deliverySlot, setDeliverySlotState] = useState<string>(DEFAULT_DELIVERY_SLOT);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const savedCart = readJsonArray<CartItem>(CART_STORAGE_KEY);
      if (savedCart) setCart(savedCart);

      const savedHub = window.localStorage.getItem(HUB_STORAGE_KEY);
      if (savedHub && DELIVERY_HUBS.some((h) => h.id === savedHub)) {
        setSelectedHubIdState(savedHub);
      }

      const savedWishlist = readJsonArray<string>(WISHLIST_STORAGE_KEY);
      if (savedWishlist) {
        setWishlistIds(savedWishlist.filter((id): id is string => typeof id === 'string'));
      }

      const savedCompare = readJsonArray<PublicProductSummary>(COMPARE_STORAGE_KEY);
      if (savedCompare) {
        setCompareProducts(savedCompare.slice(0, MAX_COMPARE_ITEMS));
      }

      const savedRecent = readJsonArray<PublicProductSummary>(RECENT_STORAGE_KEY);
      if (savedRecent) {
        setRecentProducts(savedRecent.slice(0, MAX_RECENT_ITEMS));
      }

      const savedOrders = readJsonArray<SimulatedOrder>(ORDERS_STORAGE_KEY);
      if (savedOrders) {
        setSimulatedOrders(savedOrders.slice(0, MAX_STORED_ORDERS));
      }

      const savedSlot = window.localStorage.getItem(SLOT_STORAGE_KEY);
      if (savedSlot && savedSlot.trim().length > 0) {
        setDeliverySlotState(savedSlot);
      }
    } catch {
      // Ignore storage read issues in restricted contexts
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    writeJsonValue(CART_STORAGE_KEY, cart);
  }, [cart, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    writeJsonValue(WISHLIST_STORAGE_KEY, wishlistIds);
  }, [wishlistIds, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    writeJsonValue(COMPARE_STORAGE_KEY, compareProducts);
  }, [compareProducts, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    writeJsonValue(RECENT_STORAGE_KEY, recentProducts);
  }, [recentProducts, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    writeJsonValue(ORDERS_STORAGE_KEY, simulatedOrders);
  }, [simulatedOrders, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(SLOT_STORAGE_KEY, deliverySlot);
    } catch {
      // ignore
    }
  }, [deliverySlot, hydrated]);

  const setSelectedHubId = useCallback((hubId: string) => {
    setSelectedHubIdState(hubId);
    try {
      window.localStorage.setItem(HUB_STORAGE_KEY, hubId);
    } catch {
      // ignore
    }
  }, []);

  const setDeliverySlot = useCallback((slot: string) => {
    setDeliverySlotState(slot);
  }, []);

  const selectedHub = useMemo(
    () => DELIVERY_HUBS.find((h) => h.id === selectedHubId) ?? DELIVERY_HUBS[0]!,
    [selectedHubId],
  );

  const addToCart = useCallback(
    (item: Omit<CartItem, 'key' | 'quantity'>, openDrawer = false) => {
      const key = `${item.variantId}:${item.offerId}`;
      setCart((prev) => {
        const idx = prev.findIndex((c) => c.key === key);
        if (idx >= 0) {
          return prev.map((c, i) => (i === idx ? { ...c, quantity: c.quantity + 1 } : c));
        }
        return [...prev, { ...item, key, quantity: 1 }];
      });
      if (openDrawer) {
        setCartOpen(true);
      }
    },
    [],
  );

  const updateQty = useCallback((key: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.key !== key));
      return;
    }
    setCart((prev) => prev.map((c) => (c.key === key ? { ...c, quantity: nextQty } : c)));
  }, []);

  const removeItem = useCallback((key: string) => {
    setCart((prev) => prev.filter((c) => c.key !== key));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const getVariantCartQty = useCallback(
    (variantId: string) =>
      cart.filter((c) => c.variantId === variantId).reduce((acc, c) => acc + c.quantity, 0),
    [cart],
  );

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);
  const cartSubtotalPaise = useMemo(
    () => cart.reduce((sum, item) => sum + item.pricePaise * item.quantity, 0),
    [cart],
  );

  const toggleWishlist = useCallback((productId: string) => {
    setWishlistIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [productId, ...prev],
    );
  }, []);

  const isWishlisted = useCallback(
    (productId: string) => wishlistIds.includes(productId),
    [wishlistIds],
  );

  const toggleCompare = useCallback((product: PublicProductSummary) => {
    setCompareProducts((prev) => {
      const exists = prev.some((p) => p.id === product.id);
      if (exists) {
        const next = prev.filter((p) => p.id !== product.id);
        if (next.length === 0) {
          setCompareOpen(false);
        }
        return next;
      }
      if (prev.length >= MAX_COMPARE_ITEMS) {
        return [...prev.slice(1), product];
      }
      return [...prev, product];
    });
  }, []);

  const isCompared = useCallback(
    (productId: string) => compareProducts.some((p) => p.id === productId),
    [compareProducts],
  );

  const clearCompare = useCallback(() => {
    setCompareProducts([]);
    setCompareOpen(false);
  }, []);

  const recordProductView = useCallback((product: PublicProductSummary) => {
    setRecentProducts((prev) => {
      if (prev[0]?.id === product.id) return prev;
      const filtered = prev.filter((p) => p.id !== product.id);
      return [product, ...filtered].slice(0, MAX_RECENT_ITEMS);
    });
  }, []);

  const recordSimulatedOrder = useCallback((order: SimulatedOrder) => {
    setSimulatedOrders((prev) => [order, ...prev].slice(0, MAX_STORED_ORDERS));
  }, []);

  const value = useMemo<StorefrontContextValue>(
    () => ({
      cart,
      cartCount,
      cartSubtotalPaise,
      cartOpen,
      setCartOpen,
      selectedHub,
      setSelectedHubId,
      activeMode,
      setActiveMode,
      addToCart,
      updateQty,
      removeItem,
      clearCart,
      getVariantCartQty,
      wishlistIds,
      toggleWishlist,
      isWishlisted,
      compareProducts,
      toggleCompare,
      isCompared,
      clearCompare,
      compareOpen,
      setCompareOpen,
      quickViewProduct,
      setQuickViewProduct,
      recentProducts,
      recordProductView,
      simulatedOrders,
      recordSimulatedOrder,
      deliverySlot,
      setDeliverySlot,
    }),
    [
      cart,
      cartCount,
      cartSubtotalPaise,
      cartOpen,
      selectedHub,
      setSelectedHubId,
      activeMode,
      addToCart,
      updateQty,
      removeItem,
      clearCart,
      getVariantCartQty,
      wishlistIds,
      toggleWishlist,
      isWishlisted,
      compareProducts,
      toggleCompare,
      isCompared,
      clearCompare,
      compareOpen,
      quickViewProduct,
      recentProducts,
      recordProductView,
      simulatedOrders,
      recordSimulatedOrder,
      deliverySlot,
      setDeliverySlot,
    ],
  );

  return <StorefrontContext.Provider value={value}>{children}</StorefrontContext.Provider>;
}

export function useStorefront() {
  const ctx = useContext(StorefrontContext);
  if (!ctx) {
    throw new Error('useStorefront must be used inside StorefrontProvider');
  }
  return ctx;
}
