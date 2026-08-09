import type { SpecFieldDef } from '../types';
import { newId } from './storage';

// 機種/PCB板號/備註/主控(CTL) 不算在這裡——那 4 項直接從 Project 既有欄位抓，不用重複填。
const SEED_LABELS = [
  '料號',
  '洗板進度',
  'BOM Check',
  'FLASH 封裝',
  'TDR確認',
  'PCBA Approve',
  '可靠度',
  'Thermal shock',
  'RTE',
  '安規',
  '驗證組合I',
  '驗證組合II',
  '驗證組合III',
  '驗證組合IV'
];

export function buildSeedSpecFields(): SpecFieldDef[] {
  return SEED_LABELS.map((label, order) => ({ id: newId(), label, type: '長文字', order }));
}
