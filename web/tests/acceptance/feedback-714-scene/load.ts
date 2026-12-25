// 구현 모듈을 실행할 때 파일 경로로 불러온다(../scene/load.ts와 같은 방식).
// 이유: 구현이 아직 없을 때도 npm run check·lint가 깨지지 않게. 모양은 contract.ts.
import { fileURLToPath } from "node:url";
import type { LivingYardApi, WindowViewApi } from "./contract";

const libDir = new URL("../../../src/lib/", import.meta.url);

/** src/lib 아래 파일 경로(구현이 맞출 자리, README "구현이 맞춰야 할 공개 이름") */
export const libPath = (rel: string): string =>
  fileURLToPath(new URL(rel, libDir));

async function load<T>(rel: string): Promise<T> {
  return (await import(/* @vite-ignore */ libPath(rel))) as T;
}

export const LIVING_YARD_MODULE = "scene/motion/living-yard.ts";
export const WINDOW_VIEW_MODULE = "features/azit/window-view.ts";

export const loadLivingYard = () => load<LivingYardApi>(LIVING_YARD_MODULE);
export const loadWindowView = () => load<WindowViewApi>(WINDOW_VIEW_MODULE);
