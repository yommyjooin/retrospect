// retro-api: api.retro.dogu.im 요청을 Cloud Run 기본 주소(*.run.app)로 넘기는 Cloudflare Worker (#80).
//
// - 메서드·경로·쿼리·본문·헤더를 UPSTREAM_URL로 넘긴다. Host는 upstream 주소가 된다.
// - 클라이언트가 보낸 X-Origin-Secret은 버리고 Worker 비밀 ORIGIN_SECRET으로 붙인다.
//   비밀이 없거나 서버 형식(영문·숫자·-·_ 32자 이상)이 아니면 넘기지 않고 503.
// - X-Forwarded-For는 클라이언트 값을 버리고 CF-Connecting-IP로 덮어쓴다(없으면 지운다).
// - 응답(상태·본문·헤더·Set-Cookie 여러 개)은 그대로 돌려준다. 리다이렉트는 따라가지 않는다.
// - 로그는 Worker 실패 두 가지에만 한 줄 남긴다(`{event, reason}`). 주소·IP·헤더·오류 원문은 넣지 않는다.
//   성공 요청에는 남기지 않는다. 요청 기록(invocation logs)은 wrangler.toml에서 끈다.
//
// 빌드 도구 없이 wrangler가 이 파일을 그대로 올린다.

const SECRET_HEADER = "x-origin-secret";
const SECRET_FORMAT = /^[A-Za-z0-9_-]{32,}$/;
// 서버(contracts/auth.md)와 같은 앞뒤 ASCII 공백류: 공백, 탭, LF, CR.
const EDGE_WHITESPACE = /^[ \t\n\r]+|[ \t\n\r]+$/g;

// reason은 "config" 또는 "fetch" 고정 문자열뿐이다. 요청에서 온 값을 넣지 않는다.
function _unavailable(reason) {
  console.error(JSON.stringify({ event: "upstream_unavailable", reason }));
  return new Response(JSON.stringify({ error: "unavailable" }), {
    status: 503,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

function _secret(env) {
  const raw = typeof env.ORIGIN_SECRET === "string" ? env.ORIGIN_SECRET : "";
  const value = raw.replace(EDGE_WHITESPACE, "");
  return SECRET_FORMAT.test(value) ? value : null;
}

// 경로 없는 https 출처만 받는다(예: https://retrospect-api-xxxx.a.run.app). 그 밖이면 null.
function _upstreamOrigin(env) {
  if (typeof env.UPSTREAM_URL !== "string") return null;
  let url;
  try {
    url = new URL(env.UPSTREAM_URL.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== "/") return null;
  return url.origin;
}

function _forwardHeaders(request, secret) {
  const headers = new Headers(request.headers);
  // Host는 fetch가 upstream 주소로 정한다.
  headers.delete("host");
  headers.set(SECRET_HEADER, secret);
  const clientIp = request.headers.get("cf-connecting-ip");
  if (clientIp) {
    headers.set("x-forwarded-for", clientIp);
  } else {
    headers.delete("x-forwarded-for");
  }
  return headers;
}

export async function handle(request, env, fetchImpl = fetch) {
  const secret = _secret(env);
  const origin = _upstreamOrigin(env);
  if (secret === null || origin === null) return _unavailable("config");

  const incoming = new URL(request.url);
  const target = origin + incoming.pathname + incoming.search;
  const hasBody = request.method !== "GET" && request.method !== "HEAD";

  try {
    return await fetchImpl(target, {
      method: request.method,
      headers: _forwardHeaders(request, secret),
      body: hasBody ? request.body : null,
      redirect: "manual",
      // 스트림 본문을 넘길 때 Node(undici)가 요구한다. Workers는 모르는 키를 무시한다.
      duplex: "half",
    });
  } catch {
    // upstream 연결 실패. 오류 내용(주소 포함)은 응답에 싣지 않는다.
    return _unavailable("fetch");
  }
}

export default {
  async fetch(request, env) {
    return handle(request, env);
  },
};
