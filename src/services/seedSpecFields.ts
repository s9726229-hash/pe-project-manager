import type { SpecFieldDef } from '../types';
import { newId } from './storage';

// 機種/PCB板號/備註/主控(CTL) 不算在這裡——那 4 項直接從 Project 既有欄位抓，不用重複填。
const SEED_SPECS: Array<{ label: string; type: '文字' | '驗證狀態' }> = [
  { label: '料號', type: '文字' },
  { label: '洗板進度', type: '驗證狀態' },
  { label: 'BOM Check', type: '驗證狀態' },
  { label: 'FLASH 封裝', type: '文字' },
  { label: 'TDR確認', type: '驗證狀態' },
  { label: 'PCBA Approve', type: '驗證狀態' },
  { label: '可靠度', type: '驗證狀態' },
  { label: 'Thermal shock', type: '驗證狀態' },
  { label: 'RTE', type: '驗證狀態' },
  { label: '安規', type: '驗證狀態' },
  { label: '驗證組合I', type: '驗證狀態' },
  { label: '驗證組合II', type: '驗證狀態' },
  { label: '驗證組合III', type: '驗證狀態' },
  { label: '驗證組合IV', type: '驗證狀態' },
];

export function buildSeedSpecFields(): SpecFieldDef[] {
  return SEED_SPECS.map((item, order) => ({ id: newId(), label: item.label, type: item.type, order }));
}
