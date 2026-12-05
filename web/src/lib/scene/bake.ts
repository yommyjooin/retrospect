// 장면을 이미지로 굽기(web-client-scene.md 1-3 bake.ts). 단체 사진·공유 이미지의 자리다.
// 지금은 장면 그림만 굽는다. 캡션 글자(단체 사진 이름 줄 등)는 그 기능 이슈에서 더한다(글꼴 로딩 뒤, web-client-ui.md 1-2).
import { drawScene } from './draw/index';
import { sceneGeom } from './layout/index';
import type { SceneInput, ScreenSize } from './types';

/** OffscreenCanvas의 쓰는 부분만 */
type OffscreenLike = {
	getContext(kind: '2d'): unknown;
	convertToBlob(opts?: { type?: string }): Promise<Blob>;
};
type OffscreenCtor = new (w: number, h: number) => OffscreenLike;

/**
 * 장면 한 장을 PNG Blob으로 굽는다. 움직임 없는 정지 장면이다.
 * OffscreenCanvas가 없는 브라우저면 null(부르는 쪽이 저장 버튼을 숨긴다).
 */
export async function bakeScene(input: SceneInput, size: ScreenSize): Promise<Blob | null> {
	const Ctor = (globalThis as { OffscreenCanvas?: OffscreenCtor }).OffscreenCanvas;
	if (!Ctor) return null;
	const geom = sceneGeom(size);
	const canvas = new Ctor(geom.pixelWidth, geom.pixelHeight);
	const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
	if (!ctx) return null;
	drawScene(ctx, input, geom, { reducedMotion: true, time: 0 });
	return canvas.convertToBlob({ type: 'image/png' });
}
