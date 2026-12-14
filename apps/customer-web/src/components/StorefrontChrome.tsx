'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { PHILPZO_BRAND, PHILPZO_COLORS } from '@philpzo/design-tokens';
import { DELIVERY_HUBS, formatInr } from '../lib/catalog-types';
import { useStorefront } from './StorefrontProvider';

export function StorefrontChrome({
  children,
  initialSearch = '',
}: {
  children: React.ReactNode;
  initialSearch?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    cart,
    cartCount,
    cartSubtotalPaise,
    cartOpen,
    setCartOpen,
    selectedHub,
    setSelectedHubId,
    activeMode,
    setActiveMode,
    updateQty,
    removeItem,
    clearCart,
  } = useStorefront();

  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<'BLINK50' | 'PHILPZO100' | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [paymentMode, setPaymentMode] = useState<'UPI' | 'CARD'>('UPI');
  const [deliveryAddress, setDeliveryAddress] = useState(
    '100 Feet Road, Indiranagar · Flat 4B',
  );
  const [simulatedReceipt, setSimulatedReceipt] = useState<{
    orderRef: string;
    totalPaise: number;
    quickCount: number;
    marketCount: number;
    paymentMode: string;
    hubLabel: string;
  } | null>(null);

  const quickItems = cart.filter((i) => i.fulfillmentMode === 'QUICK');
  const marketItems = cart.filter((i) => i.fulfillmentMode === 'MARKETPLACE');

  const quickSubtotalPaise = quickItems.reduce((s, i) => s + i.pricePaise * i.quantity, 0);
  const marketSubtotalPaise = marketItems.reduce((s, i) => s + i.pricePaise * i.quantity, 0);

  const quickFreeThreshold = 19900; // ₹199
  const marketFreeThreshold = 49900; // ₹499
  const quickFeePaise =
    quickItems.length === 0 || quickSubtotalPaise >= quickFreeThreshold ? 0 : 2500;
  const marketFeePaise =
    marketItems.length === 0 || marketSubtotalPaise >= marketFreeThreshold ? 0 : 4900;

  let discountPaise = 0;
  if (appliedCoupon === 'BLINK50' && quickSubtotalPaise >= 29900) {
    discountPaise = 5000;
  } else if (appliedCoupon === 'PHILPZO100' && cartSubtotalPaise >= 100000) {
    discountPaise = 10000;
  }

  const grandTotalPaise = Math.max(
    0,
    cartSubtotalPaise + quickFeePaise + marketFeePaise - discountPaise,
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const qs = new URLSearchParams();
    if (searchTerm.trim()) {
      qs.set('q', searchTerm.trim());
    }
    if (activeMode !== 'ALL') {
      qs.set('mode', activeMode.toLowerCase());
    }
    const query = qs.toString();
    router.push(query ? `/catalog?${query}` : '/catalog');
  };

  const handleModeSelect = (mode: 'ALL' | 'QUICK' | 'MARKETPLACE') => {
    setActiveMode(mode);
    if (pathname === '/catalog') {
      const qs = new URLSearchParams();
      if (searchTerm.trim()) qs.set('q', searchTerm.trim());
      if (mode !== 'ALL') qs.set('mode', mode.toLowerCase());
      const query = qs.toString();
      router.push(query ? `/catalog?${query}` : '/catalog');
    }
  };

  const handleApplyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    setCouponError(null);
    if (code === 'BLINK50') {
      if (quickSubtotalPaise < 29900) {
        setCouponError('Add ₹299+ of Quick items to apply BLINK50.');
        return;
      }
      setAppliedCoupon('BLINK50');
      return;
    }
    if (code === 'PHILPZO100') {
      if (cartSubtotalPaise < 100000) {
        setCouponError('Cart subtotal must be ₹1,000+ to apply PHILPZO100.');
        return;
      }
      setAppliedCoupon('PHILPZO100');
      return;
    }
    setCouponError('Try BLINK50 (Quick ₹299+) or PHILPZO100 (₹1,000+).');
  };

  const handleSimulatedCheckout = () => {
    if (cart.length === 0) return;
    const orderRef = `PHZ-${Date.now().toString().slice(-6)}`;
    setSimulatedReceipt({
      orderRef,
      totalPaise: grandTotalPaise,
      quickCount: quickItems.reduce((s, i) => s + i.quantity, 0),
      marketCount: marketItems.reduce((s, i) => s + i.quantity, 0),
      paymentMode,
      hubLabel: `${selectedHub.city} ${selectedHub.pincode} · ${selectedHub.hubName}`,
    });
    clearCart();
    setAppliedCoupon(null);
    setCouponInput('');
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header className="store-header">
        <div className="store-container">
          <div className="store-header-main">
            <Link
              href="/"
              style={{
                textDecoration: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
              }}
            >
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '0.6rem',
                  background: `linear-gradient(135deg, ${PHILPZO_COLORS.antiqueGold} 0%, #f1cc75 100%)`,
                  color: '#221f1d',
                  display: 'grid',
                  placeItems: 'center',
                  fontWeight: 800,
                  fontSize: '1.1rem',
                  fontFamily: 'var(--font-display, Georgia, serif)',
                }}
              >
                P
              </div>
              <div>
                <div
                  style={{
                    fontFamily: 'var(--font-display, Georgia, serif)',
                    fontSize: '1.4rem',
                    fontWeight: 700,
                    letterSpacing: '0.03em',
                    lineHeight: 1,
                  }}
                >
                  {PHILPZO_BRAND.company}
                </div>
                <div style={{ fontSize: '0.68rem', color: PHILPZO_COLORS.antiqueGold, marginTop: 2 }}>
                  Quick {selectedHub.etaMins}m + Marketplace
                </div>
              </div>
            </Link>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                background: 'rgba(255,255,255,0.1)',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: '0.65rem',
                padding: '0.35rem 0.65rem',
                fontSize: '0.78rem',
                cursor: 'pointer',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  background: '#0c7a48',
                  color: '#fff',
                  padding: '0.18rem 0.42rem',
                  borderRadius: '0.35rem',
                  fontWeight: 700,
                  fontSize: '0.72rem',
                  whiteSpace: 'nowrap',
                }}
              >
                {selectedHub.etaMins} MINS
              </span>
              <select
                aria-label="Select delivery city and dark store"
                value={selectedHub.id}
                onChange={(e) => setSelectedHubId(e.target.value)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#ffffff',
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  maxWidth: '210px',
                }}
              >
                {DELIVERY_HUBS.map((hub) => (
                  <option key={hub.id} value={hub.id} style={{ color: '#221f1d' }}>
                    {hub.city} {hub.pincode} · {hub.hubName}
                  </option>
                ))}
              </select>
            </label>

            <form
              onSubmit={handleSearchSubmit}
              className="store-search-form"
              style={{
                display: 'flex',
                alignItems: 'center',
                background: '#ffffff',
                borderRadius: '0.65rem',
                overflow: 'hidden',
                border: '1px solid rgba(255,255,255,0.2)',
              }}
            >
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search Alphonso mangoes, A2 milk, 5G phones, OLED laptops..."
                aria-label="Search catalog"
                style={{
                  flex: 1,
                  border: 'none',
                  padding: '0.62rem 0.9rem',
                  fontSize: '0.88rem',
                  color: '#221f1d',
                  outline: 'none',
                }}
              />
              <button
                type="submit"
                style={{
                  background: PHILPZO_COLORS.antiqueGold,
                  color: '#221f1d',
                  border: 'none',
                  padding: '0.62rem 1rem',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                }}
              >
                Search
              </button>
            </form>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <Link
                href="/account"
                style={{
                  color: '#ffffff',
                  textDecoration: 'none',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  padding: '0.45rem 0.7rem',
                  borderRadius: '0.5rem',
                  background: 'rgba(255,255,255,0.08)',
                }}
              >
                Account
              </Link>
              <Link
                href="/login"
                style={{
                  color: PHILPZO_COLORS.antiqueGold,
                  textDecoration: 'none',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  padding: '0.45rem 0.65rem',
                }}
              >
                Sign In
              </Link>
            </div>

            <button
              type="button"
              onClick={() => {
                setSimulatedReceipt(null);
                setCartOpen(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
                background: cartCount > 0 ? '#0c7a48' : 'rgba(255,255,255,0.12)',
                color: '#ffffff',
                border: '1px solid rgba(255,255,255,0.2)',
                borderRadius: '0.65rem',
                padding: '0.5rem 0.9rem',
                fontWeight: 700,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              <span>Cart ({cartCount})</span>
              {cartCount > 0 ? (
                <span className="tabular-nums" style={{ opacity: 0.95 }}>
                  · {formatInr(cartSubtotalPaise)}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        <div className="store-subbar">
          <div className="store-container">
            <div className="store-subbar-inner">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => handleModeSelect('ALL')}
                  className={`mode-pill ${activeMode === 'ALL' ? 'mode-pill--active' : ''}`}
                >
                  All Store
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSelect('QUICK')}
                  className={`mode-pill ${activeMode === 'QUICK' ? 'mode-pill--quick-active' : ''}`}
                >
                  Quick {selectedHub.etaMins}m (Groceries &amp; Fresh)
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSelect('MARKETPLACE')}
                  className={`mode-pill ${activeMode === 'MARKETPLACE' ? 'mode-pill--active' : ''}`}
                >
                  Marketplace (Electronics &amp; Fashion)
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.78rem' }}>
                <Link href="/catalog?category=groceries-fresh" style={{ textDecoration: 'none', color: '#f3ebdd', whiteSpace: 'nowrap' }}>
                  Fruits &amp; Veg
                </Link>
                <Link href="/catalog?category=dairy-breakfast" style={{ textDecoration: 'none', color: '#f3ebdd', whiteSpace: 'nowrap' }}>
                  Dairy &amp; Eggs
                </Link>
                <Link href="/catalog?category=smartphones-5g" style={{ textDecoration: 'none', color: '#f3ebdd', whiteSpace: 'nowrap' }}>
                  5G Phones
                </Link>
                <Link href="/catalog?category=laptops-computing" style={{ textDecoration: 'none', color: '#f3ebdd', whiteSpace: 'nowrap' }}>
                  Laptops
                </Link>
                <Link href="/catalog?category=mens-fashion" style={{ textDecoration: 'none', color: '#f3ebdd', whiteSpace: 'nowrap' }}>
                  Fashion
                </Link>
                <Link href="/catalog" style={{ textDecoration: 'none', color: PHILPZO_COLORS.antiqueGold, fontWeight: 700, whiteSpace: 'nowrap' }}>
                  All Categories
                </Link>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main style={{ flex: 1, padding: '1.5rem 0 3rem' }}>
        <div className="store-container">{children}</div>
      </main>

      <footer
        style={{
          backgroundColor: '#251c21',
          color: '#e5ddd0',
          borderTop: `3px solid ${PHILPZO_COLORS.antiqueGold}`,
          padding: '2.25rem 0',
          fontSize: '0.84rem',
        }}
      >
        <div
          className="store-container"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1.5rem',
          }}
        >
          <div style={{ display: 'grid', gap: '0.45rem', alignContent: 'start' }}>
            <strong
              style={{
                fontFamily: 'var(--font-display, Georgia, serif)',
                fontSize: '1.25rem',
                color: '#ffffff',
              }}
            >
              {PHILPZO_BRAND.productName}
            </strong>
            <span style={{ color: '#c4b8aa', lineHeight: 1.5 }}>
              India-first hybrid quick-commerce and multi-seller marketplace in INR (₹).
            </span>
          </div>

          <div style={{ display: 'grid', gap: '0.4rem', alignContent: 'start' }}>
            <strong style={{ color: PHILPZO_COLORS.antiqueGold }}>Shop</strong>
            <Link href="/catalog?mode=quick" style={{ textDecoration: 'none' }}>
              Quick {selectedHub.etaMins}-Min Groceries
            </Link>
            <Link href="/catalog?mode=marketplace" style={{ textDecoration: 'none' }}>
              Marketplace Electronics &amp; Fashion
            </Link>
            <Link href="/catalog" style={{ textDecoration: 'none' }}>
              Browse All Products
            </Link>
          </div>

          <div style={{ display: 'grid', gap: '0.4rem', alignContent: 'start' }}>
            <strong style={{ color: PHILPZO_COLORS.antiqueGold }}>Ecosystem Portals</strong>
            <a href="http://localhost:3001" style={{ textDecoration: 'none' }}>
              Seller &amp; Vendor Portal
            </a>
            <a href="http://localhost:3002" style={{ textDecoration: 'none' }}>
              Marketplace Admin Console
            </a>
            <a href="http://localhost:3003" style={{ textDecoration: 'none' }}>
              Dark-Store Operations Portal
            </a>
          </div>

          <div style={{ display: 'grid', gap: '0.4rem', alignContent: 'start' }}>
            <strong style={{ color: PHILPZO_COLORS.antiqueGold }}>Active Dark Store</strong>
            <span>
              {selectedHub.city} ({selectedHub.pincode})
            </span>
            <span style={{ color: '#9edcb9' }}>
              {selectedHub.hubName} · {selectedHub.capacityLabel}
            </span>
            <span style={{ fontSize: '0.76rem', color: '#a89d90', marginTop: '0.25rem' }}>
              Local preview storefront · Cart checkout uses local simulation
            </span>
          </div>
        </div>
      </footer>

      {cartOpen ? (
        <div
          className="drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Shopping Cart"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCartOpen(false);
          }}
        >
          <aside className="drawer-panel">
            <div
              style={{
                padding: '1rem 1.25rem',
                background: PHILPZO_COLORS.burgundy,
                color: '#ffffff',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderBottom: `2px solid ${PHILPZO_COLORS.antiqueGold}`,
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                  Your Basket ({cartCount} {cartCount === 1 ? 'item' : 'items'})
                </div>
                <div style={{ fontSize: '0.75rem', opacity: 0.9 }}>
                  Delivering to {selectedHub.city} {selectedHub.pincode} · {selectedHub.hubName}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close cart"
                onClick={() => setCartOpen(false)}
                style={{
                  background: 'rgba(255,255,255,0.16)',
                  border: 'none',
                  color: '#ffffff',
                  borderRadius: '0.45rem',
                  padding: '0.35rem 0.65rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '1rem 1.25rem', display: 'grid', gap: '1rem', alignContent: 'start' }}>
              {simulatedReceipt ? (
                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid #8bd4ac',
                    borderRadius: '0.85rem',
                    padding: '1.25rem',
                    display: 'grid',
                    gap: '0.65rem',
                  }}
                >
                  <div style={{ color: '#0c7a48', fontWeight: 800, fontSize: '1.05rem' }}>
                    Simulated Order Confirmed · {simulatedReceipt.orderRef}
                  </div>
                  <p style={{ margin: 0, fontSize: '0.86rem', color: '#4c4641' }}>
                    Payment via {simulatedReceipt.paymentMode} (local simulation) for{' '}
                    <strong className="tabular-nums">{formatInr(simulatedReceipt.totalPaise)}</strong>
                    .
                  </p>
                  <div style={{ fontSize: '0.82rem', color: '#5e5751', display: 'grid', gap: '0.25rem' }}>
                    {simulatedReceipt.quickCount > 0 ? (
                      <div>
                        Express Shipment: {simulatedReceipt.quickCount} item(s) · ETA{' '}
                        {selectedHub.etaMins} mins ({simulatedReceipt.hubLabel})
                      </div>
                    ) : null}
                    {simulatedReceipt.marketCount > 0 ? (
                      <div>
                        Marketplace Shipment: {simulatedReceipt.marketCount} item(s) · Standard
                        Courier (2–3 days)
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSimulatedReceipt(null);
                      setCartOpen(false);
                    }}
                    className="add-btn add-btn--market"
                    style={{ justifySelf: 'start', marginTop: '0.35rem' }}
                  >
                    Continue Shopping
                  </button>
                </div>
              ) : cart.length === 0 ? (
                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid var(--border-warm)',
                    borderRadius: '0.85rem',
                    padding: '2rem 1.25rem',
                    textAlign: 'center',
                    display: 'grid',
                    gap: '0.6rem',
                  }}
                >
                  <strong style={{ fontSize: '1.05rem' }}>Your basket is empty</strong>
                  <span style={{ fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
                    Add chilled groceries for {selectedHub.etaMins}-min express delivery or
                    electronics &amp; fashion from verified marketplace sellers.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCartOpen(false);
                      router.push('/catalog');
                    }}
                    className="add-btn"
                    style={{ justifySelf: 'center', marginTop: '0.4rem' }}
                  >
                    Browse Products
                  </button>
                </div>
              ) : (
                <>
                  {quickItems.length > 0 ? (
                    <section
                      style={{
                        background: '#ffffff',
                        border: '1px solid #c3e6d3',
                        borderRadius: '0.85rem',
                        padding: '0.9rem',
                        display: 'grid',
                        gap: '0.7rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '0.88rem', color: '#0c7a48' }}>
                          Express Shipment · Delivery in {selectedHub.etaMins} mins
                        </strong>
                        <span style={{ fontSize: '0.76rem', color: '#0c7a48', fontWeight: 600 }}>
                          {quickFeePaise === 0 ? 'FREE Delivery' : `Add ${formatInr(quickFreeThreshold - quickSubtotalPaise)} for FREE`}
                        </span>
                      </div>
                      {quickItems.map((item) => (
                        <CartRow
                          key={item.key}
                          item={item}
                          onQty={(q) => updateQty(item.key, q)}
                          onRemove={() => removeItem(item.key)}
                        />
                      ))}
                    </section>
                  ) : null}

                  {marketItems.length > 0 ? (
                    <section
                      style={{
                        background: '#ffffff',
                        border: '1px solid var(--border-warm)',
                        borderRadius: '0.85rem',
                        padding: '0.9rem',
                        display: 'grid',
                        gap: '0.7rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '0.88rem', color: PHILPZO_COLORS.burgundy }}>
                          Marketplace Shipment · Standard 2–3 Days
                        </strong>
                        <span style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                          {marketFeePaise === 0 ? 'FREE Shipping' : '₹49 shipping'}
                        </span>
                      </div>
                      {marketItems.map((item) => (
                        <CartRow
                          key={item.key}
                          item={item}
                          onQty={(q) => updateQty(item.key, q)}
                          onRemove={() => removeItem(item.key)}
                        />
                      ))}
                    </section>
                  ) : null}

                  <section
                    style={{
                      background: '#ffffff',
                      border: '1px solid var(--border-warm)',
                      borderRadius: '0.85rem',
                      padding: '0.9rem',
                      display: 'grid',
                      gap: '0.65rem',
                    }}
                  >
                    <strong style={{ fontSize: '0.86rem' }}>Promo &amp; Delivery Details</strong>
                    <div style={{ display: 'flex', gap: '0.45rem' }}>
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        placeholder="Promo code (BLINK50 or PHILPZO100)"
                        style={{
                          flex: 1,
                          padding: '0.45rem 0.65rem',
                          border: '1px solid var(--border-strong)',
                          borderRadius: '0.45rem',
                          fontSize: '0.82rem',
                        }}
                      />
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        className="add-btn add-btn--market"
                      >
                        Apply
                      </button>
                    </div>
                    {couponError ? (
                      <span style={{ fontSize: '0.76rem', color: '#b42318' }}>{couponError}</span>
                    ) : appliedCoupon ? (
                      <span style={{ fontSize: '0.76rem', color: '#0c7a48', fontWeight: 600 }}>
                        Applied {appliedCoupon} (-{formatInr(discountPaise)})
                      </span>
                    ) : null}

                    <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.78rem' }}>
                      <span>Delivery Address</span>
                      <input
                        type="text"
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        style={{
                          padding: '0.45rem 0.65rem',
                          border: '1px solid var(--border-strong)',
                          borderRadius: '0.45rem',
                          fontSize: '0.82rem',
                        }}
                      />
                    </label>

                    <div style={{ display: 'flex', gap: '0.5rem', fontSize: '0.8rem' }}>
                      <button
                        type="button"
                        onClick={() => setPaymentMode('UPI')}
                        style={{
                          flex: 1,
                          padding: '0.45rem',
                          borderRadius: '0.45rem',
                          border:
                            paymentMode === 'UPI'
                              ? `2px solid ${PHILPZO_COLORS.burgundy}`
                              : '1px solid var(--border-strong)',
                          background: paymentMode === 'UPI' ? '#f9f1f4' : '#ffffff',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        UPI (Simulated)
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMode('CARD')}
                        style={{
                          flex: 1,
                          padding: '0.45rem',
                          borderRadius: '0.45rem',
                          border:
                            paymentMode === 'CARD'
                              ? `2px solid ${PHILPZO_COLORS.burgundy}`
                              : '1px solid var(--border-strong)',
                          background: paymentMode === 'CARD' ? '#f9f1f4' : '#ffffff',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Card (Simulated)
                      </button>
                    </div>
                  </section>
                </>
              )}
            </div>

            {cart.length > 0 && !simulatedReceipt ? (
              <div
                style={{
                  background: '#ffffff',
                  borderTop: '1px solid var(--border-warm)',
                  padding: '0.95rem 1.25rem',
                  display: 'grid',
                  gap: '0.45rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                  <span>Items Subtotal</span>
                  <span className="tabular-nums">{formatInr(cartSubtotalPaise)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                  <span>Delivery &amp; Handling</span>
                  <span className="tabular-nums">
                    {quickFeePaise + marketFeePaise === 0
                      ? 'FREE'
                      : formatInr(quickFeePaise + marketFeePaise)}
                  </span>
                </div>
                {discountPaise > 0 ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: '#0c7a48' }}>
                    <span>Promo Discount</span>
                    <span className="tabular-nums">-{formatInr(discountPaise)}</span>
                  </div>
                ) : null}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontWeight: 800,
                    fontSize: '1.05rem',
                    paddingTop: '0.35rem',
                    borderTop: '1px solid var(--border-warm)',
                  }}
                >
                  <span>Grand Total (INR)</span>
                  <span className="tabular-nums">{formatInr(grandTotalPaise)}</span>
                </div>
                <button
                  type="button"
                  onClick={handleSimulatedCheckout}
                  style={{
                    marginTop: '0.35rem',
                    background: '#0c7a48',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '0.6rem',
                    padding: '0.78rem 1rem',
                    fontWeight: 700,
                    fontSize: '0.92rem',
                    cursor: 'pointer',
                  }}
                >
                  Place Simulated Order · {formatInr(grandTotalPaise)}
                </button>
              </div>
            ) : null}
          </aside>
        </div>
      ) : null}
    </div>
  );
}

function CartRow({
  item,
  onQty,
  onRemove,
}: {
  item: {
    key: string;
    productName: string;
    variantTitle: string;
    vendorName: string;
    pricePaise: number;
    fulfillmentMode: 'QUICK' | 'MARKETPLACE';
    mediaId: string | null;
    quantity: number;
  };
  onQty: (q: number) => void;
  onRemove: () => void;
}) {
  return (
    <div style={{ display: 'flex', gap: '0.7rem', alignItems: 'center' }}>
      <div
        style={{
          width: '54px',
          height: '54px',
          borderRadius: '0.5rem',
          background: '#fbfaf7',
          border: '1px solid var(--border-warm)',
          flexShrink: 0,
          display: 'grid',
          placeItems: 'center',
          overflow: 'hidden',
        }}
      >
        {item.mediaId ? (
          <img
            src={`/api/media/${item.mediaId}`}
            alt={item.productName}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        ) : null}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '0.84rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {item.productName}
        </div>
        <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
          {item.variantTitle} · {item.vendorName}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.2rem' }}>
          <strong className="tabular-nums" style={{ fontSize: '0.86rem' }}>
            {formatInr(item.pricePaise * item.quantity)}
          </strong>
          <button
            type="button"
            onClick={onRemove}
            style={{
              background: 'none',
              border: 'none',
              color: '#8c6718',
              fontSize: '0.72rem',
              cursor: 'pointer',
              padding: 0,
            }}
          >
            Remove
          </button>
        </div>
      </div>
      <div
        className={`qty-stepper ${item.fulfillmentMode === 'MARKETPLACE' ? 'qty-stepper--market' : ''}`}
      >
        <button type="button" aria-label="Decrease quantity" onClick={() => onQty(item.quantity - 1)}>
          -
        </button>
        <span style={{ padding: '0 0.35rem' }}>{item.quantity}</span>
        <button type="button" aria-label="Increase quantity" onClick={() => onQty(item.quantity + 1)}>
          +
        </button>
      </div>
    </div>
  );
}
