// 구현 모듈을 실행할 때 불러온다. 경로를 문자열 변수로 넘기는 이유: 구현이 아직 없을 때도
// `npm run lint`(타입 기반 규칙)가 깨지지 않게 하려고. 실제 export의 타입은 public-api.test.ts가 정적으로 확인한다.
import { fileURLToPath } from 'node:url';
import type { DrawApi, LayoutApi, MotionApi, PaletteApi, WatchApi } from './contract';

const sceneDir = new URL('../../../src/lib/scene/', import.meta.url);

/** src/lib/scene 아래 파일 경로(구현이 맞출 자리, README.md) */
export const scenePath = (rel: string): string => fileURLToPath(new URL(rel, sceneDir));

async function load<T>(rel: string): Promise<T> {
	return (await import(/* @vite-ignore */ scenePath(rel))) as T;
}

export const loadLayout = () => load<LayoutApi>('layout/index.ts');
export const loadDraw = () => load<DrawApi>('draw/index.ts');
export const loadMotion = () => load<MotionApi>('motion/index.ts');
export const loadPalette = () => load<PaletteApi>('palette.ts');
export const loadWatch = () => load<WatchApi>('watch.ts');
