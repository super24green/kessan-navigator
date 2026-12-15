import { IDBFactory } from "fake-indexeddb";
import { resetDBConnection } from "@/lib/db/local";

/** 端末を切り替える（端末ごとに別の IndexedDB を持つ） */
export async function useDevice(factory: IDBFactory) {
  await resetDBConnection();
  (globalThis as { indexedDB: IDBFactory }).indexedDB = factory;
}
export const newDevice = () => new IDBFactory();
