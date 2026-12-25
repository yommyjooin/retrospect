// 방문 분석 비콘이 초대 경로를 밖으로 보내지 않는다(#671, web-client-rules.md 1-2 "측정 요청").
// #787: 가짜 비콘을 helpers.ts로 옮기고 고정 기다림을 뺐다. 나머지 경로는 allowlist.e2e.ts가 본다.
import { expect, test } from '@playwright/test';
import { CODE, installApi } from '../flow-01b/fake-api';
import { codeField, enterButton, openFirstAddress } from '../flow-01b/helpers';
import {
	documents,
	expectBeaconRan,
	expectNoBeaconHere,
	expectOnlyListedPathsReported,
	hideTab,
	installBeacon,
	pathOf,
	reports
} from './helpers';

test('entering_an_invite_code_on_the_first_address_opens_the_yard_in_a_new_document_without_the_beacon', async ({ page }) => {
	// 링크가 아니라 앱 코드가 옮기는 이동(goto)
	await installBeacon(page);
	await installApi(page);
	await openFirstAddress(page);
	await expectBeaconRan(page);
	await codeField(page).pressSequentially(CODE);
	await enterButton(page).click();
	await expect.poll(() => pathOf(page)).toMatch(/^\/i\//);
	await expectNoBeaconHere(page);
	await hideTab(page);
	expect((await documents(page)).at(-1)).toMatch(/^\/i\//);
	expect((await reports(page)).map((r) => r.location)).toContain('/');
	await expectOnlyListedPathsReported(page);
});

test('a_yard_opened_by_its_invite_link_has_no_beacon', async ({ page }) => {
	const beacon = await installBeacon(page);
	await installApi(page);
	await page.goto(`/i/${CODE}`);
	await expectNoBeaconHere(page);
	await hideTab(page);
	expect(beacon.requests).toEqual([]);
	expect(await reports(page)).toEqual([]);
});
