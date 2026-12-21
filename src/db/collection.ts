import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { photoUri, removeAllPhotos, removePhoto, storePhoto } from './photos';

import type { Recognition } from '@/ai/recognize';
import type { RawRecognition } from '@/ai/schema';
import { rarityFor, type Access } from '@/game/stats';
import { estimateQuote, type PriceQuote } from '@/pricing/lookup';
import type { RarityId } from '@/theme';

// 图鉴（DESIGN.md 第 8 节）。只有 scans 一张表，车型由 car_id 分组得到，
// 这样次数、首次时间、封面都不会和扫描记录对不上。

export interface SavedScan {
  id: number;
  carId: string;
  photoUri: string;
  raw: RawRecognition;
  /** 查价没完成就退出 app 时，用 AI 估价代替 */
  price: PriceQuote;
  rarity: RarityId;
  access: Access;
  scannedAt: number;
}

export interface CollectedCar {
  id: string;
  /** 最近一次扫描，图鉴里的封面和数据都用它 */
  latest: SavedScan;
  scanCount: number;
  firstScannedAt: number;
}

interface ScanRow {
  id: number;
  car_id: string;
  photo: string;
  raw: string;
  price: string | null;
  access: Access;
  scanned_at: number;
}

let opening: Promise<SQLiteDatabase> | null = null;

function database(): Promise<SQLiteDatabase> {
  opening ??= open().catch((e) => {
    opening = null; // 打开失败下次再试
    throw e;
  });
  return opening;
}

async function open(): Promise<SQLiteDatabase> {
  const db = await openDatabaseAsync('waink.db');
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS scans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_id TEXT NOT NULL,
      photo TEXT NOT NULL,
      raw TEXT NOT NULL,
      price TEXT,
      access TEXT NOT NULL,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      scanned_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS scans_car ON scans (car_id);
  `);
  return db;
}

/** 同一车系算一款。用查价的车系名，因为 AI 每次写的型号可能带不同配置（"Q8" / "Q8 55 TFSI"） */
export function carIdOf(raw: RawRecognition): string {
  const name = raw.listing_model.trim()
    ? `${raw.listing_make} ${raw.listing_model}`
    : `${raw.make} ${raw.model}`;
  return (
    name
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '') || 'unknown'
  );
}

/** 存一次扫描。count 是这款车一共扫过几次，1 就是新车。 */
export async function saveScan(
  recognition: Recognition,
  photo: string,
  access: Access,
): Promise<{ id: number; carId: string; count: number }> {
  const db = await database();
  const carId = carIdOf(recognition.raw);
  const stored = await storePhoto(photo);
  const { lastInsertRowId } = await db.runAsync(
    'INSERT INTO scans (car_id, photo, raw, access, provider, model, scanned_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      carId,
      stored,
      JSON.stringify(recognition.raw),
      access,
      recognition.provider,
      recognition.model,
      Date.now(),
    ],
  );
  return { id: lastInsertRowId, carId, count: await countScans(db, carId) };
}

/** 存价格。查价期间车型可能被手动改掉，所以要对上 raw 才写。 */
export async function savePrice(scanId: number, raw: RawRecognition, price: PriceQuote): Promise<void> {
  const db = await database();
  await db.runAsync('UPDATE scans SET price = ? WHERE id = ? AND raw = ?', [
    JSON.stringify(price),
    scanId,
    JSON.stringify(raw),
  ]);
}

/** 手动改车型：这次扫描换到新的车型下，旧价格作废 */
export async function correctScan(scanId: number, raw: RawRecognition): Promise<{ carId: string; count: number }> {
  const db = await database();
  const carId = carIdOf(raw);
  await db.runAsync('UPDATE scans SET car_id = ?, raw = ?, price = NULL WHERE id = ?', [
    carId,
    JSON.stringify(raw),
    scanId,
  ]);
  return { carId, count: await countScans(db, carId) };
}

async function countScans(db: SQLiteDatabase, carId: string): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM scans WHERE car_id = ?', [carId]);
  return row?.n ?? 1;
}

export async function listCars(): Promise<CollectedCar[]> {
  const db = await database();
  const rows = await db.getAllAsync<ScanRow & { n: number; first_at: number }>(`
    SELECT s.*, c.n, c.first_at
    FROM scans s
    JOIN (SELECT MAX(id) AS last_id, COUNT(*) AS n, MIN(scanned_at) AS first_at FROM scans GROUP BY car_id) c
      ON s.id = c.last_id
    ORDER BY s.id DESC
  `);
  return rows.flatMap((row) => {
    const latest = toScan(row);
    return latest ? [{ id: row.car_id, latest, scanCount: row.n, firstScannedAt: row.first_at }] : [];
  });
}

/** 一款车的全部扫描，最近的在前 */
export async function listScans(carId: string): Promise<SavedScan[]> {
  const db = await database();
  const rows = await db.getAllAsync<ScanRow>('SELECT * FROM scans WHERE car_id = ? ORDER BY id DESC', [carId]);
  return rows.flatMap((row) => toScan(row) ?? []);
}

export async function countToday(): Promise<number> {
  const db = await database();
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM scans WHERE scanned_at >= ?', [
    new Date().setHours(0, 0, 0, 0),
  ]);
  return row?.n ?? 0;
}

/** 删除一款车的全部扫描和照片 */
export async function deleteCar(carId: string): Promise<void> {
  const db = await database();
  const rows = await db.getAllAsync<{ photo: string }>('SELECT photo FROM scans WHERE car_id = ?', [carId]);
  await db.runAsync('DELETE FROM scans WHERE car_id = ?', [carId]);
  for (const { photo } of rows) {
    try {
      removePhoto(photo);
    } catch {
      // 照片删不掉只是占点空间，记录已经删了
    }
  }
}

/** 清空图鉴 */
export async function deleteAll(): Promise<void> {
  const db = await database();
  await db.runAsync('DELETE FROM scans');
  try {
    removeAllPhotos();
  } catch {
    // 同上
  }
}

/** 内容损坏的记录返回 null，不让一条坏数据弄垮整个图鉴 */
function toScan(row: ScanRow): SavedScan | null {
  let raw: RawRecognition;
  let price: PriceQuote;
  try {
    raw = JSON.parse(row.raw) as RawRecognition;
    price = row.price
      ? (JSON.parse(row.price) as PriceQuote)
      : estimateQuote(raw.estimated_value_usd, '没有查完市场价');
  } catch {
    return null;
  }
  return {
    id: row.id,
    carId: row.car_id,
    photoUri: photoUri(row.photo),
    raw,
    price,
    rarity: rarityFor(price.median, price.currency, raw.is_classic_or_limited),
    access: row.access,
    scannedAt: row.scanned_at,
  };
}
