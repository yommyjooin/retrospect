// `node --test infra/worker/test/`: Node 22는 디렉터리 인자를 재귀로 찾지 않고 모듈(index.js)로 연다.
// 그래서 이 파일이 테스트 파일들을 불러온다. 새 *.test.js를 만들면 여기에 한 줄 더한다.
import "./proxy.test.js";
