export type AdminModuleKey =
  | 'dashboard'
  | 'website_builder'
  | 'homepage'
  | 'products'
  | 'categories'
  | 'brands'
  | 'collections'
  | 'inventory'
  | 'orders'
  | 'customers'
  | 'coupons'
  | 'navigation'
  | 'media'
  | 'pages'
  | 'header'
  | 'footer'
  | 'theme'
  | 'reviews'
  | 'seo'
  | 'emails'
  | 'engagement'
  | 'shipping'
  | 'payments'
  | 'tax'
  | 'users'
  | 'reports'
  | 'settings'
  | 'activity';

export interface PermissionEntry {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  publish: boolean;
}

export type PermissionMap = Record<string, PermissionEntry>;

export interface AdminNavItemMeta {
  key: AdminModuleKey;
  label: string;
  group: string;
}

export const ADMIN_MODULES: AdminNavItemMeta[] = [
  { key: 'dashboard', label: 'Dashboard', group: 'Overview & Builder' },
  { key: 'website_builder', label: 'Website Builder', group: 'Overview & Builder' },
  { key: 'homepage', label: 'Homepage Management', group: 'Overview & Builder' },
  { key: 'products', label: 'Products', group: 'Catalog & Inventory' },
  { key: 'categories', label: 'Categories', group: 'Catalog & Inventory' },
  { key: 'brands', label: 'Brands', group: 'Catalog & Inventory' },
  { key: 'collections', label: 'Collections', group: 'Catalog & Inventory' },
  { key: 'inventory', label: 'Inventory', group: 'Catalog & Inventory' },
  { key: 'orders', label: 'Orders', group: 'Sales & Customers' },
  { key: 'customers', label: 'Customers', group: 'Sales & Customers' },
  { key: 'coupons', label: 'Discounts & Coupons', group: 'Sales & Customers' },
  { key: 'reviews', label: 'Reviews', group: 'Sales & Customers' },
  { key: 'navigation', label: 'Navigation & Menus', group: 'Storefront Design' },
  { key: 'media', label: 'Media Library', group: 'Storefront Design' },
  { key: 'pages', label: 'Content & Pages', group: 'Storefront Design' },
  { key: 'header', label: 'Header Management', group: 'Storefront Design' },
  { key: 'footer', label: 'Footer Management', group: 'Storefront Design' },
  { key: 'theme', label: 'Theme & Branding', group: 'Storefront Design' },
  { key: 'seo', label: 'SEO Management', group: 'Growth & Comms' },
  { key: 'emails', label: 'Email & Notifications', group: 'Growth & Comms' },
  { key: 'engagement', label: 'Customer Engagement & Notifications', group: 'Growth & Comms' },
  { key: 'shipping', label: 'Shipping & Delivery', group: 'Operations & Config' },
  { key: 'payments', label: 'Payment Settings', group: 'Operations & Config' },
  { key: 'tax', label: 'Tax Settings', group: 'Operations & Config' },
  { key: 'users', label: 'User & Role Management', group: 'System & Governance' },
  { key: 'reports', label: 'Reports & Analytics', group: 'System & Governance' },
  { key: 'settings', label: 'Website Settings', group: 'System & Governance' },
  { key: 'activity', label: 'Activity Logs', group: 'System & Governance' },
];

export const ADMIN_MODULE_GROUPS = [
  'Overview & Builder',
  'Catalog & Inventory',
  'Sales & Customers',
  'Storefront Design',
  'Growth & Comms',
  'Operations & Config',
  'System & Governance',
];
