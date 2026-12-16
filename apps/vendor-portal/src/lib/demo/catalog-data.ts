/**
 * Demo data for Vendor Portal - simplified version
 */

export interface VendorDashboardStats {
  totalRevenue: number;
  totalOrders: number;
  totalCustomers: number;
  activeProducts: number;
  thisMonthRevenue: number;
  growthRate: number;
}

export interface VendorProductSummary {
  id: string;
  name: string;
  sku: string;
  price: number;
  stock: number;
  status: 'active' | 'low_stock' | 'out_of_stock';
}

export interface VendorAnalytics {
  date: string;
  sales: number;
  orders: number;
  newCustomers: number;
  refunds: number;
}

export interface VendorDashboardData {
  stats: VendorDashboardStats;
  recentOrders: Array<{
    orderId: string;
    customer: string;
    amount: number;
    status: string;
    date: string;
  }>;
  analytics: VendorAnalytics[];
  topProducts: Array<{
    id: string;
    name: string;
    sales: number;
    revenue: number;
  }>;
}

export interface VendorProduct {
  id: string;
  name: string;
  sku: string;
  price: number;
  stock: number;
  status?: 'active' | 'low_stock' | 'out_of_stock';
  description?: string;
  category: string;
  isDemo: boolean;
}

export const DEMO_VENDOR_STATS: VendorDashboardStats = {
  totalRevenue: 12500000,
  totalOrders: 1842,
  totalCustomers: 312,
  activeProducts: 47,
  thisMonthRevenue: 2350000,
  growthRate: 12.5,
};

export const DEMO_VENDOR_PRODUCTS: VendorProduct[] = [
  {
    id: 'prod-1',
    name: 'Premium Leather Wallet',
    sku: 'VL-001',
    price: 8990,
    stock: 47,
    status: 'active',
    category: 'Accessories',
    isDemo: true,
  },
  {
    id: 'prod-2',
    name: 'Handcrafted Leather Wallet',
    sku: 'VL-002',
    price: 12990,
    stock: 12,
    status: 'low_stock',
    category: 'Accessories',
    isDemo: true,
  },
  {
    id: 'prod-3',
    name: 'Premium Leather Belt',
    sku: 'VB-001',
    price: 5990,
    stock: 89,
    status: 'active',
    category: 'Accessories',
    isDemo: true,
  },
  {
    id: 'prod-4',
    name: 'Handcrafted Wallet',
    sku: 'VL-003',
    price: 7990,
    stock: 23,
    status: 'active',
    category: 'Accessories',
    isDemo: true,
  },
  {
    id: 'prod-5',
    name: 'Leather Passport Cover',
    sku: 'VC-001',
    price: 5990,
    stock: 67,
    status: 'active',
    category: 'Accessories',
    isDemo: true,
  },
  {
    id: 'prod-6',
    name: 'Handmade Leather Wallet',
    sku: 'VL-004',
    price: 6990,
    stock: 8,
    status: 'out_of_stock',
    category: 'Accessories',
    isDemo: true,
  },
];

export const VENDOR_DEMO_STATS: VendorDashboardStats = {
  totalRevenue: 2350000,
  totalOrders: 89,
  totalCustomers: 23,
  activeProducts: 12,
  thisMonthRevenue: 890000,
  growthRate: 8.5,
};

export const VENDOR_DEMO_ORDERS: Array<{
  orderId: string;
  customer: string;
  amount: number;
  status: string;
  date: string;
}> = [
  {
    orderId: 'ORD-20240101-001',
    customer: 'John Smith',
    amount: 125000,
    status: 'delivered',
    date: '2024-01-15',
  },
  {
    orderId: 'ORD-20240101-002',
    customer: 'Maria Silva',
    amount: 89000,
    status: 'delivered',
    date: '2024-01-16',
  },
  {
    orderId: 'ORD-20240101-003',
    customer: 'Robert Johnson',
    amount: 75000,
    status: 'processing',
    date: '2024-01-17',
  },
];

export const VENDOR_DEMO_ANALYTICS: Array<{
  date: string;
  sales: number;
  orders: number;
  newCustomers: number;
  refunds: number;
}> = [
  {
    date: '2024-01-01',
    sales: 89000,
    orders: 5,
    newCustomers: 3,
    refunds: 0,
  },
  {
    date: '2024-01-15',
    sales: 125000,
    orders: 5,
    newCustomers: 2,
    refunds: 0,
  },
  {
    date: '2024-01-31',
    sales: 115000,
    orders: 6,
    newCustomers: 3,
    refunds: 1,
  },
];

export const VENDOR_DEMO_TOP_PRODUCTS: Array<{
  id: string;
  name: string;
  sales: number;
  revenue: number;
}> = [
  {
    id: 'prod-1',
    name: 'Premium Leather Wallet',
    sales: 45,
    revenue: 449500,
  },
  {
    id: 'prod-3',
    name: 'Premium Leather Belt',
    sales: 38,
    revenue: 227400,
  },
  {
    id: 'prod-3',
    name: 'Premium Leather Belt',
    sales: 38,
    revenue: 227400,
  },
];

export const VENDOR_DEMO_PRODUCTS: VendorProduct[] = [
  {
    id: 'prod-1',
    name: 'Premium Leather Wallet',
    sku: 'VL-001',
    price: 8990,
    stock: 47,
    status: 'active',
    category: 'Accessories',
    isDemo: true,
  },
  {
    id: 'prod-2',
    name: 'Handcrafted Leather Wallet',
    sku: 'VL-002',
    price: 12990,
    stock: 12,
    status: 'low_stock',
    category: 'Accessories',
    isDemo: true,
  },
  {
    id: 'prod-3',
    name: 'Premium Leather Belt',
    sku: 'VB-001',
    price: 5990,
    stock: 89,
    status: 'active',
    category: 'Accessories',
    isDemo: true,
  },
  {
    id: 'prod-3',
    name: 'Premium Leather Belt',
    sku: 'VB-001',
    price: 5990,
    stock: 89,
    status: 'active',
    category: 'Accessories',
    isDemo: true,
  },
];

export interface VendorDashboardData {
  stats: VendorDashboardStats;
  recentOrders: Array<{
    orderId: string;
    customer: string;
    amount: number;
    status: string;
    date: string;
  }>;
  analytics: VendorAnalytics[];
  topProducts: Array<{
    id: string;
    name: string;
    sales: number;
    revenue: number;
  }>;
}
