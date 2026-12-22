// 응답이 진짜 서버 모양인지 본다(이슈 #679). 기준은 서버가 만든 OpenAPI(web/src/lib/api/openapi.json)다.
// 앞 판의 가짜 API(모의 API·인수 테스트 가짜)는 서버가 보내지 않는 summary.ornament_roster를 줘서, 그 키만 읽는 화면이
// 시험에서는 통과하고 운영에서는 사람을 그리지 못했다. 이 파일은 응답에서 "스키마에 없는 키"의 경로를 모두 찾는다.
import { readFileSync } from "node:fs";

interface Schema {
  $ref?: string;
  type?: string | string[];
  properties?: Record<string, Schema>;
  items?: Schema;
  anyOf?: Schema[];
  oneOf?: Schema[];
  allOf?: Schema[];
}

interface OpenApi {
  components: { schemas: Record<string, Schema> };
}

const OPENAPI = JSON.parse(
  readFileSync(
    new URL("../../../src/lib/api/openapi.json", import.meta.url),
    "utf8",
  ),
) as OpenApi;

function resolve(s: Schema): Schema {
  let cur = s;
  for (let guard = 0; cur.$ref && guard < 20; guard += 1) {
    const name = cur.$ref.replace("#/components/schemas/", "");
    const next = OPENAPI.components.schemas[name];
    if (!next) throw new Error(`openapi에 스키마 ${name}이 없다`);
    cur = next;
  }
  return cur;
}

/** 스키마 이름(components.schemas)의 정의. 없으면 던진다 */
export function schemaOf(name: string): Schema {
  const s = OPENAPI.components.schemas[name];
  if (!s) throw new Error(`openapi에 스키마 ${name}이 없다`);
  return s;
}

/** 스키마 이름의 속성 키(정렬) */
export function schemaKeys(name: string): string[] {
  return Object.keys(resolve(schemaOf(name)).properties ?? {}).sort();
}

function walk(
  schema: Schema,
  value: unknown,
  path: string,
  out: string[],
): void {
  const s = resolve(schema);
  const choices = s.anyOf ?? s.oneOf;
  if (choices) {
    if (value === null && choices.some((c) => resolve(c).type === "null"))
      return;
    // 가장 적게 어긋나는 갈래로 본다
    let best: string[] | null = null;
    for (const c of choices) {
      if (resolve(c).type === "null") continue;
      const found: string[] = [];
      walk(c, value, path, found);
      if (best === null || found.length < best.length) best = found;
    }
    out.push(...(best ?? []));
    return;
  }
  if (s.allOf) {
    for (const c of s.allOf) walk(c, value, path, out);
    return;
  }
  if (Array.isArray(value)) {
    if (s.items)
      value.forEach((v, i) => walk(s.items as Schema, v, `${path}[${i}]`, out));
    return;
  }
  if (value !== null && typeof value === "object" && s.properties) {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const sub = s.properties[k];
      if (!sub) out.push(`${path}.${k}`);
      else walk(sub, v, `${path}.${k}`, out);
    }
  }
}

/**
 * value에서 스키마(name)에 없는 키의 경로를 모두 돌려준다(예: "$.summary.ornament_roster").
 * 빈 배열이면 서버 모양을 넘지 않는다. 값의 형식(숫자 범위 등)은 보지 않는다.
 */
export function extraKeys(name: string, value: unknown): string[] {
  const out: string[] = [];
  walk(schemaOf(name), value, "$", out);
  return out;
}

/** GET /invites/{code}/summary 200 응답의 스키마 이름(openapi paths에서 읽은 값) */
export const SUMMARY_RESULT = "SummaryResult";
