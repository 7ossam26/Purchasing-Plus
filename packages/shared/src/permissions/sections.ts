import { sectionsUi as copy } from '../i18n/ar.js';

import { modules, type Module } from './modules.js';
import type { PermissionKey } from './registry.js';

/** A hub that holds screens and other hubs. It has no permission key of its own. */
export interface Section {
  id: string;
  label: string;
  description: string;
  icon: string;
  path: string;
  items: readonly SectionNode[];
}
export type SectionNode = Module | Section;

function screen(id: string): Module {
  const found = modules.find((item) => item.id === id);
  if (!found) throw new Error('Unknown module in the section tree: ' + id);
  return found;
}
export const isSection = (node: SectionNode): node is Section =>
  'items' in node;

/**
 * The navigation tree behind Home, in display order. Adding a screen to a hub is one line here.
 * The purchasing workspace has no tile: it is a tab beside the requests list.
 */
export const homeSections: readonly SectionNode[] = [
  {
    ...copy.procurement,
    id: 'procurement',
    icon: 'ShoppingCart',
    path: '/procurement',
    items: [
      {
        ...copy.materials,
        id: 'materials',
        icon: 'Layers',
        path: '/procurement/materials',
        items: [screen('requests'), screen('directPurchases')],
      },
      screen('supplyDeals'),
      screen('supplyInstall'),
    ],
  },
  {
    ...copy.inventory,
    id: 'inventory',
    icon: 'Boxes',
    path: '/inventory',
    items: [screen('catalog'), screen('stock'), screen('stockTransfers')],
  },
  screen('supplierAccounts'),
  {
    ...copy.finance,
    id: 'finance',
    icon: 'Landmark',
    path: '/finance',
    items: [screen('treasuries'), screen('custodies')],
  },
  {
    ...copy.sites,
    id: 'sitesHub',
    icon: 'MapPin',
    path: '/sites',
    items: [screen('sites'), screen('siteCosts')],
  },
  screen('reports'),
  screen('masterData'),
  {
    ...copy.administration,
    id: 'administration',
    icon: 'UserCog',
    path: '/admin',
    items: [
      screen('users'),
      screen('roles'),
      screen('settings'),
      screen('data'),
      screen('audit'),
      screen('maintenance'),
      screen('superadmins'),
    ],
  },
];

/** Keys that open a node: its own for a screen, any descendant's for a hub. */
export function sectionKeys(node: SectionNode): PermissionKey[] {
  return isSection(node)
    ? [...new Set(node.items.flatMap(sectionKeys))]
    : node.anyOf;
}
/** True when nothing under the node works yet, so a hub never hides that from its parent. */
export function isPlanned(node: SectionNode): boolean {
  return isSection(node) ? node.items.every(isPlanned) : Boolean(node.planned);
}
/** Every hub in the tree, parents before children. */
export function sectionList(
  nodes: readonly SectionNode[] = homeSections,
): Section[] {
  return nodes
    .filter(isSection)
    .flatMap((node) => [node, ...sectionList(node.items)]);
}
/** The nodes from a Home tile down to the one at `path`, or an empty list outside the tree. */
export function sectionTrail(
  path: string,
  nodes: readonly SectionNode[] = homeSections,
): SectionNode[] {
  for (const node of nodes) {
    if (node.path === path) return [node];
    if (isSection(node)) {
      const below = sectionTrail(path, node.items);
      if (below.length) return [node, ...below];
    }
  }
  return [];
}
