import {
  cashUi,
  costUi,
  masterData as copy,
  purchasingUi,
  reportsUi,
  requestUi,
  sectionsUi,
  supportUi,
} from '../i18n/ar.js';
import { reportHubKeys } from '../reports.js';

import type { PermissionKey } from './registry.js';
import { purchasingKeys } from './registry.js';
export interface Module {
  id: string;
  label: string;
  description: string;
  icon: string;
  path: string;
  kind: 'admin' | 'support' | 'masterData' | 'reports' | 'operations';
  parent?: string;
  /** Its place is settled and it opens a «قريبًا» page; the work itself isn't built yet. */
  planned?: true;
  anyOf: PermissionKey[];
  children?: { path: string; anyOf: PermissionKey[] }[];
}
function planned(
  id: keyof typeof sectionsUi.planned,
  icon: string,
  path: string,
): Module {
  const { label, description } = sectionsUi.planned[id];
  return {
    id,
    label,
    description,
    icon,
    path,
    kind: 'operations',
    planned: true,
    anyOf: [`${id}.view`],
  };
}
export const modules: Module[] = [
  {
    id: 'purchasing',
    label: purchasingUi.title,
    description: purchasingUi.description,
    icon: 'ShoppingCart',
    path: '/purchasing',
    kind: 'operations',
    anyOf: purchasingKeys,
  },
  {
    id: 'requests',
    label: sectionsUi.order,
    description: requestUi.description,
    icon: 'ClipboardList',
    path: '/requests',
    kind: 'operations',
    anyOf: ['requests.view'],
  },
  {
    id: 'directPurchases',
    label: costUi.direct,
    description: costUi.directDescription,
    icon: 'HandCoins',
    path: '/procurement/materials/direct',
    kind: 'operations',
    anyOf: ['directPurchases.view'],
  },
  planned('supplyDeals', 'Truck', '/procurement/supply'),
  planned('supplyInstall', 'Hammer', '/procurement/supply-install'),
  planned('stock', 'Warehouse', '/inventory/stock'),
  planned('stockTransfers', 'ArrowLeftRight', '/inventory/transfers'),
  planned('supplierAccounts', 'FileCheck', '/supplier-accounts'),
  {
    id: 'treasuries',
    label: cashUi.treasuries,
    description: cashUi.treasuriesDescription,
    icon: 'Vault',
    path: '/finance/treasuries',
    kind: 'operations',
    anyOf: ['treasuries.view'],
    children: [{ path: ':treasuryId', anyOf: ['treasuries.view'] }],
  },
  {
    id: 'custodies',
    label: cashUi.custodies,
    description: cashUi.custodiesDescription,
    icon: 'Wallet',
    path: '/finance/custodies',
    kind: 'operations',
    anyOf: ['custodies.view'],
    children: [{ path: ':userId', anyOf: ['custodies.viewAll'] }],
  },
  {
    id: 'siteCosts',
    label: costUi.costs,
    description: costUi.costsDescription,
    icon: 'Receipt',
    path: '/sites/costs',
    kind: 'operations',
    anyOf: ['siteCosts.view'],
    children: [{ path: ':siteId', anyOf: ['siteCosts.view'] }],
  },
  {
    id: 'catalog',
    label: copy.items,
    description: copy.itemsDescription,
    icon: 'Package',
    path: '/catalog',
    kind: 'operations',
    anyOf: ['catalog.view'],
  },
  {
    id: 'reports',
    label: reportsUi.title,
    description: reportsUi.description,
    icon: 'ChartColumn',
    path: '/reports',
    kind: 'reports',
    anyOf: reportHubKeys,
  },
  {
    id: 'users',
    label: 'المستخدمون',
    description: 'إدارة حسابات المستخدمين',
    icon: 'Users',
    path: '/admin/users',
    kind: 'admin',
    anyOf: ['users.view'],
  },
  {
    id: 'roles',
    label: 'الأدوار والصلاحيات',
    description: 'تحديد صلاحيات الأدوار',
    icon: 'Shield',
    path: '/admin/roles',
    kind: 'admin',
    anyOf: ['roles.view'],
    children: [
      { path: 'new', anyOf: ['roles.manage'] },
      { path: ':roleId', anyOf: ['roles.manage'] },
    ],
  },
  {
    id: 'sites',
    label: sectionsUi.siteRecords,
    description: 'إدارة مواقع العمل',
    icon: 'MapPin',
    path: '/master-data/sites',
    kind: 'masterData',
    parent: '/master-data',
    anyOf: ['sites.view'],
  },
  {
    id: 'settings',
    label: 'الإعدادات',
    description: 'ضبط إعدادات النظام',
    icon: 'Settings',
    path: '/admin/settings',
    kind: 'admin',
    anyOf: ['settings.manage'],
  },
  {
    id: 'data',
    label: 'إدارة البيانات',
    description: 'استيراد البيانات وتصديرها',
    icon: 'Database',
    path: '/admin/data',
    kind: 'admin',
    anyOf: ['data.import', 'data.export'],
  },
  {
    id: 'audit',
    label: supportUi.audit.title,
    description: supportUi.audit.description,
    icon: 'History',
    path: '/admin/audit',
    kind: 'support',
    anyOf: ['system.auditLog'],
  },
  {
    id: 'maintenance',
    label: supportUi.maintenance,
    description: supportUi.maintenanceDescription,
    icon: 'Wrench',
    path: '/admin/maintenance',
    kind: 'support',
    anyOf: ['system.maintenance'],
  },
  {
    id: 'superadmins',
    label: supportUi.accounts.title,
    description: supportUi.accounts.description,
    icon: 'Key',
    path: '/admin/superadmins',
    kind: 'support',
    anyOf: ['system.superadmins'],
  },
  {
    id: 'masterData',
    label: 'التكويدات',
    description: 'تصفح البيانات الأساسية',
    icon: 'Folder',
    path: '/master-data',
    kind: 'masterData',
    anyOf: ['masterData.view'],
  },
];
