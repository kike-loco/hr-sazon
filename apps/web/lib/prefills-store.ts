import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { isStatus, STATUSES, type Status } from "@sazon/screening";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import {
  isPrefill,
  sortPrefills,
  type Prefill,
} from "@/lib/prefills";

export type { Prefill };

type PrefillsBoard = { prefills: Prefill[] };

const file = resolve(process.env.PREFILLS_PATH ?? "data/prefills.json");

function catalogs(): Record<"en" | "es", Record<Status, string[]>> {
  return {
    en: en.quickReplies as Record<Status, string[]>,
    es: es.quickReplies as Record<Status, string[]>,
  };
}

function seedFromCatalogs(): Prefill[] {
  const cat = catalogs();
  const now = new Date().toISOString();
  const out: Prefill[] = [];
  for (const status of STATUSES) {
    const enList = cat.en[status] ?? [];
    const esList = cat.es[status] ?? [];
    const count = Math.max(enList.length, esList.length);
    for (let i = 0; i < count; i += 1) {
      const textEn = enList[i] ?? esList[i] ?? "";
      const textEs = esList[i] ?? enList[i] ?? "";
      if (!textEn.trim() && !textEs.trim()) continue;
      out.push({
        id: randomUUID(),
        status,
        textEn,
        textEs,
        updatedAt: now,
      });
    }
  }
  return out;
}

function readDisk(): Prefill[] {
  if (!existsSync(file)) {
    const seeded = seedFromCatalogs();
    writeDisk(seeded);
    return seeded;
  }
  try {
    const body = JSON.parse(readFileSync(file, "utf8")) as PrefillsBoard;
    if (!Array.isArray(body.prefills)) return [];
    return body.prefills.filter(isPrefill);
  } catch {
    return [];
  }
}

function writeDisk(prefills: Prefill[]) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ prefills }, null, 2));
}

export async function listPrefills(): Promise<Prefill[]> {
  return sortPrefills(readDisk());
}

export async function createPrefill(input: {
  status: Status;
  textEn: string;
  textEs: string;
}): Promise<Prefill> {
  const row: Prefill = {
    id: randomUUID(),
    status: input.status,
    textEn: input.textEn.trim(),
    textEs: input.textEs.trim(),
    updatedAt: new Date().toISOString(),
  };
  const all = readDisk();
  all.push(row);
  writeDisk(all);
  return row;
}

export async function updatePrefill(
  id: string,
  patch: Partial<Pick<Prefill, "status" | "textEn" | "textEs">>,
): Promise<Prefill | null> {
  const all = readDisk();
  const index = all.findIndex((row) => row.id === id);
  if (index < 0) return null;
  const current = all[index]!;
  const next: Prefill = {
    ...current,
    status: patch.status && isStatus(patch.status) ? patch.status : current.status,
    textEn: typeof patch.textEn === "string" ? patch.textEn.trim() : current.textEn,
    textEs: typeof patch.textEs === "string" ? patch.textEs.trim() : current.textEs,
    updatedAt: new Date().toISOString(),
  };
  all[index] = next;
  writeDisk(all);
  return next;
}

export async function deletePrefill(id: string): Promise<boolean> {
  const all = readDisk();
  const next = all.filter((row) => row.id !== id);
  if (next.length === all.length) return false;
  writeDisk(next);
  return true;
}
