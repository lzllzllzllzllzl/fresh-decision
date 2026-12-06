import type { Product } from './types.js';

export type CatalogFruit = Product & {
  category: string;
  active: boolean;
  note: string;
};

/**
 * 全量水果品类档案。active 的三种进入今日批次和计算；
 * 其余只保存在折纸品类库里，等有批次数据时再接入。
 */
export const fruitCatalog: CatalogFruit[] = [
  { id: 'blueberry', name: '蓝莓', spec: '125g / 盒', unit: '盒', referencePrice: 19.9, purchasePrice: 12.5, elasticity: 0.85, category: '浆果', active: true, note: '当日鲜食' },
  { id: 'cherry', name: '车厘子', spec: '500g / 盒', unit: '盒', referencePrice: 49.9, purchasePrice: 32, elasticity: 0.65, category: '核果', active: true, note: '礼盒与家庭装' },
  { id: 'tomato', name: '小番茄', spec: '500g / 盒', unit: '盒', referencePrice: 12.9, purchasePrice: 7.5, elasticity: 0.9, category: '茄果', active: true, note: '日常高频' },
  { id: 'mango', name: '芒果', spec: '1 个 / 盒', unit: '盒', referencePrice: 12.9, purchasePrice: 8.2, elasticity: 0.8, category: '热带', active: false, note: '后熟品类' },
  { id: 'banana', name: '香蕉', spec: '1 把 / 份', unit: '份', referencePrice: 9.9, purchasePrice: 5.8, elasticity: 0.95, category: '热带', active: false, note: '走量品类' },
  { id: 'apple', name: '苹果', spec: '4 个 / 袋', unit: '袋', referencePrice: 16.9, purchasePrice: 10.6, elasticity: 0.7, category: '仁果', active: false, note: '耐放品类' },
  { id: 'grape', name: '阳光玫瑰', spec: '500g / 盒', unit: '盒', referencePrice: 29.9, purchasePrice: 21, elasticity: 0.6, category: '浆果', active: false, note: '高客单' },
  { id: 'orange', name: '脐橙', spec: '4 个 / 袋', unit: '袋', referencePrice: 15.9, purchasePrice: 9.8, elasticity: 0.75, category: '柑橘', active: false, note: '家庭常备' },
  { id: 'pear', name: '秋月梨', spec: '2 个 / 袋', unit: '袋', referencePrice: 18.9, purchasePrice: 12.4, elasticity: 0.7, category: '仁果', active: false, note: '耐放品类' },
  { id: 'kiwi', name: '猕猴桃', spec: '6 个 / 盒', unit: '盒', referencePrice: 19.9, purchasePrice: 13.2, elasticity: 0.8, category: '浆果', active: false, note: '后熟品类' },
  { id: 'strawberry', name: '草莓', spec: '250g / 盒', unit: '盒', referencePrice: 25.9, purchasePrice: 18.5, elasticity: 0.6, category: '浆果', active: false, note: '易损品类' },
  { id: 'dragonfruit', name: '火龙果', spec: '1 个 / 份', unit: '份', referencePrice: 13.9, purchasePrice: 8.9, elasticity: 0.8, category: '热带', active: false, note: '切果搭配' },
  { id: 'lemon', name: '香水柠檬', spec: '3 个 / 袋', unit: '袋', referencePrice: 11.9, purchasePrice: 7.2, elasticity: 0.9, category: '柑橘', active: false, note: '调味与饮品' },
  { id: 'pineapple', name: '凤梨', spec: '1 个 / 份', unit: '份', referencePrice: 19.9, purchasePrice: 12.8, elasticity: 0.75, category: '热带', active: false, note: '现场削皮' },
  { id: 'watermelon', name: '麒麟西瓜', spec: '半个 / 份', unit: '份', referencePrice: 22.9, purchasePrice: 14.6, elasticity: 0.85, category: '瓜类', active: false, note: '按份切售' },
];

export const extraFruits = fruitCatalog.filter(fruit => !fruit.active);

export type FruitPalette = {
  light: string;
  mid: string;
  base: string;
  dark: string;
  edge: string;
  leaf: string;
  leafLight: string;
};

const palettes: Record<string, FruitPalette> = {
  blueberry: { light: '#a2afc7', mid: '#7f91b1', base: '#566684', dark: '#424d63', edge: '#3b465a', leaf: '#849467', leafLight: '#b2bd91' },
  cherry: { light: '#dc8e79', mid: '#c86d60', base: '#b5524b', dark: '#913b3b', edge: '#713c38', leaf: '#74865a', leafLight: '#bdc89b' },
  tomato: { light: '#e69b7b', mid: '#d97d61', base: '#c85f4b', dark: '#aa4c3c', edge: '#934837', leaf: '#7b8d55', leafLight: '#aebc86' },
  mango: { light: '#f4cf86', mid: '#e5ae5b', base: '#d99843', dark: '#b4762f', edge: '#87551f', leaf: '#7f9256', leafLight: '#b4c189' },
  banana: { light: '#f4dd8c', mid: '#e5c55f', base: '#d6b044', dark: '#b28c2f', edge: '#7f6320', leaf: '#7d8f53', leafLight: '#b3c083' },
  apple: { light: '#dd8a74', mid: '#c96455', base: '#b54c43', dark: '#8d3735', edge: '#6b2a2b', leaf: '#7f9255', leafLight: '#b1c184' },
  grape: { light: '#a892b8', mid: '#89719c', base: '#705a84', dark: '#554366', edge: '#41324f', leaf: '#7d9257', leafLight: '#b2c286' },
  orange: { light: '#f0b56d', mid: '#e09a4c', base: '#d18439', dark: '#a96125', edge: '#7e4618', leaf: '#718b50', leafLight: '#a9bd7c' },
  pear: { light: '#d7d795', mid: '#c0c477', base: '#a9b05f', dark: '#848c43', edge: '#5f672f', leaf: '#7a8f54', leafLight: '#b0c184' },
  kiwi: { light: '#b39a70', mid: '#967d55', base: '#7f6741', dark: '#604b2e', edge: '#47361f', leaf: '#7e9256', leafLight: '#b6c58d' },
  strawberry: { light: '#e28b7d', mid: '#cf665c', base: '#bc4b47', dark: '#923633', edge: '#6e2728', leaf: '#6f8b4d', leafLight: '#a9bd78' },
  dragonfruit: { light: '#d985a8', mid: '#c25d89', base: '#a94773', dark: '#853258', edge: '#632342', leaf: '#83a05b', leafLight: '#b8c98b' },
  lemon: { light: '#f1df85', mid: '#e3ce62', base: '#d2bb45', dark: '#a8932c', edge: '#7d6c1c', leaf: '#7c9153', leafLight: '#b5c386' },
  pineapple: { light: '#e6c477', mid: '#d2a854', base: '#bd8f3e', dark: '#956a28', edge: '#6f4d1a', leaf: '#648449', leafLight: '#a2b876' },
  watermelon: { light: '#e08a7c', mid: '#cf6a61', base: '#bf544e', dark: '#9c3f3d', edge: '#74302f', leaf: '#5b7f4c', leafLight: '#93ae73' },
};

export function fruitVisual(productId: string): FruitPalette {
  return palettes[productId] ?? palettes.blueberry;
}
