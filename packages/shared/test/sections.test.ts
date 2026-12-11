import { describe, expect, it } from 'vitest';

import { sectionsUi } from '../src/i18n/ar.js';
import {
  homeSections,
  isPlanned,
  isSection,
  modules,
  registry,
  sectionKeys,
  sectionList,
  sectionTrail,
  type SectionNode,
} from '../src/permissions/index.js';

const flatten = (nodes: readonly SectionNode[]): SectionNode[] =>
  nodes.flatMap((node) => [
    node,
    ...(isSection(node) ? flatten(node.items) : []),
  ]);
const all = flatten(homeSections);

describe('section tree', () => {
  it('gives every node one place, a unique id and a unique path', () => {
    expect(new Set(all.map((node) => node.id)).size).toBe(all.length);
    expect(new Set(all.map((node) => node.path)).size).toBe(all.length);
  });
  it('reaches every module from Home except the purchasing tab', () => {
    const reached = new Set(all.map((node) => node.id));
    expect(
      modules.filter((item) => !reached.has(item.id)).map((item) => item.id),
    ).toEqual(['purchasing']);
  });
  it('nests the purchasing types the way the business buys', () => {
    expect(
      sectionTrail('/procurement/materials/direct').map((node) => node.label),
    ).toEqual(['المشتريات', 'شراء خامة', 'شراء مباشر']);
    expect(sectionTrail('/requests').map((node) => node.label)).toEqual([
      'المشتريات',
      'شراء خامة',
      'طلبية',
    ]);
    const procurement = sectionList().find(({ id }) => id === 'procurement')!;
    expect(procurement.items.map((node) => node.label)).toEqual([
      'شراء خامة',
      'توريد',
      'توريد وتركيب',
    ]);
    expect(sectionTrail('/nowhere')).toEqual([]);
  });
  it('opens a hub with any key below it and no other key', () => {
    const materials = sectionList().find(({ id }) => id === 'materials')!;
    expect(sectionKeys(materials)).toEqual([
      'requests.view',
      'directPurchases.view',
    ]);
    for (const section of sectionList()) {
      const below = new Set(
        flatten(section.items).flatMap((node) =>
          isSection(node) ? [] : node.anyOf,
        ),
      );
      expect(new Set(sectionKeys(section))).toEqual(below);
    }
  });
});

describe('planned screens', () => {
  it('mark a hub as planned only while nothing inside it works', () => {
    expect(homeSections.filter(isPlanned).map((node) => node.id)).toEqual([
      'supplierAccounts',
      'finance',
    ]);
  });
  const planned = modules.filter((item) => item.planned);
  it('each have their own grantable key and say what they will hold', () => {
    expect(planned).toHaveLength(9);
    const keys = planned.flatMap((item) => item.anyOf);
    expect(new Set(keys).size).toBe(planned.length);
    for (const key of keys)
      expect(registry.find((entry) => entry.key === key)).toMatchObject({
        superadminOnly: false,
        requires: [],
      });
    for (const item of planned)
      expect(
        sectionsUi.planned[item.id as keyof typeof sectionsUi.planned].contents
          .length,
      ).toBeGreaterThan(1);
  });
});
