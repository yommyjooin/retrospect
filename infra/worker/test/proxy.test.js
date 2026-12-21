// node --test infra/worker/test/  (의존성 없음, Node 22)
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

import worker, { handle } from "../src/index.js";

const UPSTREAM = "https://retrospect-api-test.a.run.app";
const SECRET = "s".repeat(20) + "-_0123456789ABCDEFxyz"; // 41자, 서버 형식
const ENV = { UPSTREAM_URL: UPSTREAM, ORIGIN_SECRET: SECRET };

// 가짜 upstream: 받은 요청을 Request로 남기고 정해진 응답을 돌려준다.
function fakeFetch(makeResponse = () => new Response("ok")) {
  const calls = [];
  const fn = async (url, init) => {
    const req = new Request(url, init);
    calls.push({ url, init, req, body: init.body ? await req.text() : null });
    return makeResponse();
  };
  fn.calls = calls;
  return fn;
}

function clientRequest(path, init = {}) {
  return new Request("https://api.retro.dogu.im" + path, init);
}

test("경로·쿼리·메서드·JSON 본문을 upstream으로 넘긴다", async () => {
  const f = fakeFetch();
  const body = JSON.stringify({ nickname: "지니", n: 1 });
  await handle(
    clientRequest("/invites/abc/answers?limit=10&q=%ED%95%9C", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }),
    ENV,
    f,
  );
  assert.equal(f.calls.length, 1);
  const { url, req, init } = f.calls[0];
  assert.equal(url, UPSTREAM + "/invites/abc/answers?limit=10&q=%ED%95%9C");
  assert.equal(req.method, "POST");
  assert.equal(f.calls[0].body, body);
  assert.equal(req.headers.get("content-type"), "application/json");
  assert.equal(init.redirect, "manual");
});

test("PUT·DELETE·PATCH 메서드도 그대로, GET은 본문 없음", async () => {
  for (const method of ["PUT", "DELETE", "PATCH", "OPTIONS"]) {
    const f = fakeFetch();
    await handle(clientRequest("/x", { method }), ENV, f);
    assert.equal(f.calls[0].req.method, method);
  }
  const f = fakeFetch();
  await handle(clientRequest("/me"), ENV, f);
  assert.equal(f.calls[0].req.method, "GET");
  assert.equal(f.calls[0].init.body, null);
});

test("Origin·Cookie·X-Client·Authorization·Content-Type은 그대로, Host는 upstream", async () => {
  const f = fakeFetch();
  await handle(
    clientRequest("/auth/session", {
      method: "POST",
      headers: {
        origin: "https://retro.dogu.im",
        cookie: "__Host-session=abc; other=1",
        "x-client": "web",
        authorization: "Bearer tok",
        "content-type": "application/json",
        host: "api.retro.dogu.im",
      },
      body: "{}",
    }),
    ENV,
    f,
  );
  const { req, init } = f.calls[0];
  assert.equal(req.headers.get("origin"), "https://retro.dogu.im");
  assert.equal(req.headers.get("cookie"), "__Host-session=abc; other=1");
  assert.equal(req.headers.get("x-client"), "web");
  assert.equal(req.headers.get("authorization"), "Bearer tok");
  assert.equal(req.headers.get("content-type"), "application/json");
  // Host 헤더를 넘기지 않으므로 fetch가 URL의 호스트(run.app)를 쓴다.
  assert.equal(init.headers.get("host"), null);
  assert.equal(new URL(req.url).host, "retrospect-api-test.a.run.app");
});

test("클라이언트가 보낸 X-Origin-Secret은 Worker 비밀로 덮어쓴다", async () => {
  const f = fakeFetch();
  await handle(clientRequest("/me", { headers: { "x-origin-secret": "guess-guess-guess-guess-guess-guess" } }), ENV, f);
  assert.equal(f.calls[0].req.headers.get("x-origin-secret"), SECRET);
});

test("비밀은 서버와 같이 앞뒤 공백류를 지워서 붙인다", async () => {
  const f = fakeFetch();
  await handle(clientRequest("/me"), { ...ENV, ORIGIN_SECRET: `\t${SECRET}\r\n` }, f);
  assert.equal(f.calls[0].req.headers.get("x-origin-secret"), SECRET);
});

test("비밀이 없거나 비었거나 서버 형식이 아니면 503이고 upstream을 부르지 않는다", async () => {
  const bad = [undefined, "", "   \n", "short-secret", "a".repeat(31), "a".repeat(40) + "+/", "a".repeat(20) + " " + "a".repeat(20)];
  for (const value of bad) {
    const f = fakeFetch();
    const env = { UPSTREAM_URL: UPSTREAM };
    if (value !== undefined) env.ORIGIN_SECRET = value;
    const res = await handle(clientRequest("/me", { headers: { "x-origin-secret": SECRET } }), env, f);
    assert.equal(res.status, 503, JSON.stringify(value));
    assert.deepEqual(await res.json(), { error: "unavailable" });
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(f.calls.length, 0);
  }
});

test("UPSTREAM_URL이 경로 없는 https 출처가 아니면 503이고 upstream을 부르지 않는다", async () => {
  const bad = [undefined, "", "not a url", "http://x.a.run.app", "https://x.a.run.app/api", "https://x.a.run.app?a=1", "https://u:p@x.a.run.app"];
  for (const value of bad) {
    const f = fakeFetch();
    const env = { ORIGIN_SECRET: SECRET };
    if (value !== undefined) env.UPSTREAM_URL = value;
    const res = await handle(clientRequest("/me"), env, f);
    assert.equal(res.status, 503, JSON.stringify(value));
    assert.equal(f.calls.length, 0);
  }
  // 끝의 / 하나는 괜찮다.
  const f = fakeFetch();
  await handle(clientRequest("/me?a=1"), { ...ENV, UPSTREAM_URL: UPSTREAM + "/" }, f);
  assert.equal(f.calls[0].url, UPSTREAM + "/me?a=1");
});

test("upstream 연결 실패는 503 unavailable이고 오류 내용을 싣지 않는다", async () => {
  const res = await handle(clientRequest("/me"), ENV, async () => {
    throw new TypeError("connect ECONNREFUSED retrospect-api-test.a.run.app");
  });
  assert.equal(res.status, 503);
  const text = await res.text();
  assert.equal(text, JSON.stringify({ error: "unavailable" }));
});

test("upstream 상태·본문·헤더와 Set-Cookie 두 개를 그대로 돌려준다", async () => {
  const f = fakeFetch(() => {
    const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store", vary: "Origin" });
    headers.append("set-cookie", "__Host-session=abc; Path=/; Secure; HttpOnly; SameSite=Lax");
    headers.append("set-cookie", "__Host-csrf=def; Path=/; Secure; SameSite=Lax");
    return new Response(JSON.stringify({ error: "conflict" }), { status: 409, headers });
  });
  const res = await handle(clientRequest("/me/nickname", { method: "PUT", body: "{}" }), ENV, f);
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: "conflict" });
  assert.equal(res.headers.get("vary"), "Origin");
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(res.headers.getSetCookie(), [
    "__Host-session=abc; Path=/; Secure; HttpOnly; SameSite=Lax",
    "__Host-csrf=def; Path=/; Secure; SameSite=Lax",
  ]);
});

test("X-Forwarded-For: 클라이언트 값을 버리고 CF-Connecting-IP로 덮어쓴다", async () => {
  const f = fakeFetch();
  await handle(
    clientRequest("/me", { headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8", "cf-connecting-ip": "203.0.113.7" } }),
    ENV,
    f,
  );
  assert.equal(f.calls[0].req.headers.get("x-forwarded-for"), "203.0.113.7");
});

test("X-Forwarded-For: CF-Connecting-IP가 없으면 클라이언트 값을 지운다", async () => {
  const f = fakeFetch();
  await handle(clientRequest("/me", { headers: { "x-forwarded-for": "1.2.3.4" } }), ENV, f);
  assert.equal(f.calls[0].req.headers.get("x-forwarded-for"), null);
});

test("기본 내보내기의 fetch 핸들러가 handle을 쓴다(비밀 없으면 503)", async () => {
  const res = await worker.fetch(clientRequest("/me"), { UPSTREAM_URL: UPSTREAM });
  assert.equal(res.status, 503);
});

function captureConsole() {
  const original = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug };
  const seen = [];
  for (const k of Object.keys(original)) console[k] = (...a) => seen.push([k, a]);
  return { seen, restore: () => Object.assign(console, original) };
}

test("성공 요청에는 로그를 남기지 않는다(console 호출 없음)", async () => {
  const c = captureConsole();
  try {
    await handle(clientRequest("/me", { headers: { cookie: "a=b", authorization: "Bearer t" } }), ENV, fakeFetch());
  } finally {
    c.restore();
  }
  assert.deepEqual(c.seen, []);
});

test("upstream이 5xx를 돌려줘도 Worker는 로그를 남기지 않는다", async () => {
  const c = captureConsole();
  try {
    const res = await handle(clientRequest("/me"), ENV, fakeFetch(() => new Response("x", { status: 502 })));
    assert.equal(res.status, 502);
  } finally {
    c.restore();
  }
  assert.deepEqual(c.seen, []);
});

test("설정 오류 503은 reason config 한 줄만 남기고 요청 정보는 없다", async () => {
  const c = captureConsole();
  try {
    await handle(
      clientRequest("/i/ABCD1234?x=secret", { headers: { "cf-connecting-ip": "203.0.113.9", cookie: "a=b" } }),
      { UPSTREAM_URL: UPSTREAM },
      fakeFetch(),
    );
  } finally {
    c.restore();
  }
  assert.equal(c.seen.length, 1);
  const [level, args] = c.seen[0];
  assert.equal(level, "error");
  assert.equal(args.length, 1);
  assert.deepEqual(JSON.parse(args[0]), { event: "upstream_unavailable", reason: "config" });
  for (const bad of ["ABCD1234", "secret", "203.0.113.9", "/i/", "a=b", "http"]) {
    assert.ok(!args[0].includes(bad), bad);
  }
});

test("upstream 연결 실패 503은 reason fetch 한 줄만 남기고 오류 원문·주소는 없다", async () => {
  const c = captureConsole();
  try {
    await handle(clientRequest("/i/ABCD1234", { headers: { "cf-connecting-ip": "203.0.113.9" } }), ENV, async () => {
      throw new TypeError("connect ECONNREFUSED retrospect-api-test.a.run.app");
    });
  } finally {
    c.restore();
  }
  assert.equal(c.seen.length, 1);
  const [level, args] = c.seen[0];
  assert.equal(level, "error");
  assert.equal(args.length, 1);
  assert.deepEqual(JSON.parse(args[0]), { event: "upstream_unavailable", reason: "fetch" });
  for (const bad of ["ABCD1234", "203.0.113.9", "ECONNREFUSED", "run.app", ENV.ORIGIN_SECRET]) {
    assert.ok(!args[0].includes(bad), bad);
  }
});

// 진짜 HTTP 경로: Node fetch(undici)로 로컬 서버에 넘겨 스트림 본문과 redirect: "manual"을 확인한다.
// UPSTREAM은 https만 받으므로 fetch 주입에서 주소만 로컬 http로 바꾼다.
async function withServer(handler, fn) {
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const local = (url, init) => fetch(url.replace(UPSTREAM, base), init);
  try {
    await fn(local, base);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

test("실제 HTTP: POST 본문 스트림과 헤더가 도착하고 Host는 upstream 쪽이다", async () => {
  let got;
  await withServer(
    (req, res) => {
      let data = "";
      req.on("data", (c) => (data += c));
      req.on("end", () => {
        got = { method: req.method, url: req.url, headers: req.headers, body: data };
        res.writeHead(201, { "content-type": "application/json" });
        res.end('{"id":1}');
      });
    },
    async (local, base) => {
      const body = JSON.stringify({ text: "한 해의 답".repeat(1000) });
      const res = await handle(
        clientRequest("/answers?x=1", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "https://retro.dogu.im", "x-origin-secret": "nope" },
          body,
        }),
        ENV,
        local,
      );
      assert.equal(res.status, 201);
      assert.deepEqual(await res.json(), { id: 1 });
      assert.equal(got.method, "POST");
      assert.equal(got.url, "/answers?x=1");
      assert.equal(got.body, body);
      assert.equal(got.headers.host, new URL(base).host);
      assert.equal(got.headers.origin, "https://retro.dogu.im");
      assert.equal(got.headers["x-origin-secret"], SECRET);
    },
  );
});

test("실제 HTTP: 3xx는 따라가지 않고 그대로, Set-Cookie 두 개도 그대로", async () => {
  let hits = 0;
  await withServer(
    (req, res) => {
      hits += 1;
      res.setHeader("set-cookie", ["a=1; Path=/; Secure", "b=2; Path=/; Secure"]);
      res.writeHead(302, { location: "/elsewhere" });
      res.end();
    },
    async (local) => {
      const res = await handle(clientRequest("/go"), ENV, local);
      assert.equal(res.status, 302);
      assert.equal(res.headers.get("location"), "/elsewhere");
      assert.deepEqual(res.headers.getSetCookie(), ["a=1; Path=/; Secure", "b=2; Path=/; Secure"]);
      assert.equal(hits, 1);
    },
  );
});
