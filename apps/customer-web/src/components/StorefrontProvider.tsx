'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  DELIVERY_HUBS,
  type CartItem,
  type DeliveryHub,
  type FulfillmentMode,
} from '../lib/catalog-types';

type StoreModeFilter = 'ALL' | FulfillmentMode;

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
}

const StorefrontContext = createContext<StorefrontContextValue | null>(null);

const CART_STORAGE_KEY = 'philpzo_storefront_cart_v1';
const HUB_STORAGE_KEY = 'philpzo_storefront_hub_v1';

export function StorefrontProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedHubId, setSelectedHubIdState] = useState<string>(DELIVERY_HUBS[0]!.id);
  const [activeMode, setActiveMode] = useState<StoreModeFilter>('ALL');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const savedCart = window.localStorage.getItem(CART_STORAGE_KEY);
      if (savedCart) {
        const parsed = JSON.parse(savedCart);
        if (Array.isArray(parsed)) {
          setCart(parsed as CartItem[]);
        }
      }
      const savedHub = window.localStorage.getItem(HUB_STORAGE_KEY);
      if (savedHub && DELIVERY_HUBS.some((h) => h.id === savedHub)) {
        setSelectedHubIdState(savedHub);
      }
    } catch {
      // Ignore storage read issues in restricted contexts
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart, hydrated]);

  const setSelectedHubId = (hubId: string) => {
    setSelectedHubIdState(hubId);
    try {
      window.localStorage.setItem(HUB_STORAGE_KEY, hubId);
    } catch {
      // ignore
    }
  };

  const selectedHub = useMemo(
    () => DELIVERY_HUBS.find((h) => h.id === selectedHubId) ?? DELIVERY_HUBS[0]!,
    [selectedHubId],
  );

  const addToCart = (item: Omit<CartItem, 'key' | 'quantity'>, openDrawer = false) => {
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
  };

  const updateQty = (key: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.key !== key));
      return;
    }
    setCart((prev) => prev.map((c) => (c.key === key ? { ...c, quantity: nextQty } : c)));
  };

  const removeItem = (key: string) => {
    setCart((prev) => prev.filter((c) => c.key !== key));
  };

  const clearCart = () => setCart([]);

  const getVariantCartQty = (variantId: string) =>
    cart.filter((c) => c.variantId === variantId).reduce((acc, c) => acc + c.quantity, 0);

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);
  const cartSubtotalPaise = useMemo(
    () => cart.reduce((sum, item) => sum + item.pricePaise * item.quantity, 0),
    [cart],
  );

  return (
    <StorefrontContext.Provider
      value={{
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
      }}
    >
      {children}
    </StorefrontContext.Provider>
  );
}

export function useStorefront() {
  const ctx = useContext(StorefrontContext);
  if (!ctx) {
    throw new Error('useStorefront must be used inside StorefrontProvider');
  }
  return ctx;
}
