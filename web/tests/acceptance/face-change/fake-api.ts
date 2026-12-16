// 프로필 수정(#487, 12-17 대표 결정) 인수 테스트의 가짜 API.
// 계약 동작(GET /me/profile {nickname, icon, nickname_changeable, icon_changeable}, PUT /me/nickname 변경권 1장,
// POST /me/icon-candidates, PUT /me/icon)은 공용 ../nickname-change/fake-api.ts에 있다(계약 answers.md, 커밋 9a0d6cf).
// 이 파일은 얼굴을 알아보기 쉬운 시험 아이콘(모자·장신구 없음)과 기본값만 더한다.
import type { Page } from "@playwright/test";
import {
  installApi,
  type Call,
  type FakeApi,
  type FakeApiOptions,
  type Icon,
  type Reply,
} from "../nickname-change/fake-api";

export { API_ORIGIN, ME, NOW } from "../nickname-change/fake-api";
export type { Call, FakeApi, Icon, Reply };

/**
 * 시험 아이콘. 모자·장신구는 없다(머리가 가려지지 않는다).
 * 화면 낭독 이름 앞부분("머리색 머리 모양 머리, 옷 색 옷")이 hair_color·hair_style·outfit_color로 정해진다.
 */
export function face(
  hairColor: number,
  hairStyle: number,
  outfit: number,
  skin = 0,
): Icon {
  return {
    skin,
    hair_style: hairStyle,
    hair_color: hairColor,
    headwear: 0,
    headwear_color: 0,
    accessory: 0,
    accessory_color: 0,
    outfit_color: outfit,
    scarf_color: 2,
  };
}

/** 지금 얼굴(바꾸기 전). 밤빛(1) 긴 머리, 초록(2) 옷. 머리색 1은 후보에 쓰지 않는다 */
export const OLD_ICON: Icon = face(1, 1, 2, 1);

/**
 * 후보 묶음 b(0부터)의 j번(0–7). 머리색은 1이 아니고(OLD_ICON과 낭독 이름이 겹치지 않는다),
 * 한 묶음 안과 앞뒤 묶음 사이에서 낭독 이름 앞부분이 서로 다르다.
 */
export function candidate(b: number, j: number): Icon {
  const colors = [6, 3, 7, 2, 4, 0, 5, 6];
  return face(colors[j] ?? 6, (b + (j === 7 ? 1 : 0)) % 4, (b * 3 + j) % 8, 2);
}
export const batch = (b: number): Icon[] =>
  Array.from({ length: 8 }, (_v, j) => candidate(b, j));

export interface ProfileApiOptions extends FakeApiOptions {
  /** 얼굴 변경권. 기본 1 */
  iconTickets?: number;
  /** 닉네임 변경권. 기본 1 */
  nicknameTickets?: number;
}

/**
 * 브라우저 시계를 NOW에 두고 이 페이지의 API 요청을 모두 가짜 API로 보낸다. 페이지를 열기 전에 부른다.
 * 기본: 닉네임 ME, 얼굴 OLD_ICON, 두 변경권 1장, 후보 묶음 batch(0), batch(1), ….
 */
export async function installProfileApi(
  page: Page,
  o: ProfileApiOptions = {},
): Promise<FakeApi> {
  const given = o.batches ?? [];
  const batches = Array.from({ length: 30 }, (_v, b) => given[b] ?? batch(b));
  return installApi(page, { icon: OLD_ICON, ...o, batches });
}
