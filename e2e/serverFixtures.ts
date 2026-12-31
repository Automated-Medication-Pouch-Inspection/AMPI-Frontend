import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page, Route } from '@playwright/test';
import { expect } from './fixtures';

// 서버 모드 검사가 함께 쓰는 흉내 낸 백엔드. 형식은 AMPI-Backend의 app/schemas/auth.py·inspection_feed.py·inspection_workflow.py 기준(0b1938a).
// 실제 서버로 확인한 결과를 대신하지 않는다.

export const ph1 = { id: '70000000-0000-4000-8000-000000000001', name: '시험약국' };
export const ph2 = { id: '70000000-0000-4000-8000-000000000002', name: '둘째약국' };
export const PASSWORD = 'test-only-password1';

/** 흉내 낸 서버의 오늘. 시계를 고정하는 검사(server-live.spec.ts)는 이 날의 낮을 쓴다. */
export const TODAY = '2026-12-28';
export const NOW = `${TODAY}T03:00:00Z`;

export const fail = (route: Route, status: number, detail: unknown) => route.fulfill({ status, json: { detail } });

type Status = 'match' | 'anomaly' | 'unreadable' | 'learning' | 'pattern_unconfirmed';
const aiResults = { match: 'match', anomaly: 'suspected', unreadable: 'unreadable', learning: null, pattern_unconfirmed: null };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC', 'base64');

type Json = Record<string, unknown>;
export interface FakeInspection extends Json { id: string; deviceId: unknown; status: Status; capturedAt: string; judgment: Json | null; judgmentHistory: unknown[]; version: number }
const reviewable = (item: FakeInspection) => ['anomaly', 'unreadable', 'pattern_unconfirmed'].includes(item.status);
const koreanDay = (value: string) => new Date(Date.parse(value) + 9 * 3600_000).toISOString().slice(0, 10);
interface FakeEvent extends Json { seq: number; unconfirmedCount: number }

/** 한 약국의 실시간 검수. 바꾸는 함수는 서버처럼 순번을 하나씩 올리며 이벤트를 남긴다. */
export class FakeFeed {
  seq = 0;
  day = TODAY;
  devices: Json[] = [];
  items: FakeInspection[] = [];
  events: FakeEvent[] = [];

  constructor(readonly pharmacyId: string, deviceNames: string[]) {
    for (const [index, name] of deviceNames.entries()) this.devices.push({ id: `${pharmacyId}-device-${index + 1}`, name, session: this.session(), status: this.status() });
  }

  session(status = 'inspecting', pattern: number[] | null = [3, 2]) { return { sessionNo: '5b6f0a52-0000-4000-8000-000000000001', status, since: `${TODAY}T02:00:00+00:00`, pattern }; }
  status(patch: Json = {}) { return { components: { camera: 'ok', edge: 'ok', server: 'ok' }, connection: 'online', maskingStatus: 'ok', offlineSince: null, ...patch }; }

  private unconfirmedItems() {
    return this.items.filter(item => reviewable(item) && !item.judgment).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  }
  private counts(items: FakeInspection[]) {
    const today = items.filter(item => item.capturedAt.startsWith(this.day));
    const waiting = this.unconfirmedItems().filter(item => items.includes(item));
    return { todayCount: today.length, todaySuspectedCount: today.filter(item => item.status === 'anomaly').length, unconfirmedCount: waiting.length, unconfirmedUnreadableCount: waiting.filter(item => item.status === 'unreadable').length };
  }

  push(event: Json) {
    const pushed = { seq: ++this.seq, occurredAt: NOW, unconfirmedCount: this.unconfirmedItems().length, ...event };
    this.events.push(pushed);
    return pushed;
  }

  /** 약포지 한 개. quiet면 처음부터 있던 것으로 둔다(이벤트를 남기지 않음). */
  pouch(status: Status, { quiet = false, device = 0, ...patch }: Json & { quiet?: boolean; device?: number } = {}) {
    const number = this.items.length + 1;
    const owner = this.devices[device];
    const id = `${this.pharmacyId}-pouch-${number}`;
    const item: FakeInspection = {
      id, deviceId: owner.id, deviceName: owner.name, sequenceNo: `#${String(number).padStart(4, '0')}`,
      capturedAt: new Date(Date.parse(`${TODAY}T02:00:00Z`) + number * 10_000).toISOString(),
      expectedCount: ['learning', 'pattern_unconfirmed'].includes(status) ? null : 3, detectedCount: status === 'unreadable' ? null : status === 'anomaly' ? 1 : 3,
      status, aiResult: aiResults[status], detections: [], images: [], unreadableReason: null, image: { url: `/api/v1/pharmacies/${this.pharmacyId}/inspections/${id}/images/top`, maskingStatus: 'ok' },
      judgment: null, judgmentHistory: [], version: 0, ...patch,
    };
    this.items.push(item);
    if (!quiet) this.push({ type: 'inspection.created', inspection: { ...item } });
    return item;
  }

  update(item: FakeInspection, status: Status, patch: Json = {}) {
    Object.assign(item, { status, aiResult: aiResults[status], expectedCount: 3 }, patch);
    return this.push({ type: 'inspection.updated', inspection: { ...item } });
  }

  /** 다른 약사의 판정. 재판정이면 앞의 판정을 기록으로 옮긴다. */
  judge(item: FakeInspection, patch: Json = {}) {
    if (item.judgment) item.judgmentHistory = [...item.judgmentHistory, item.judgment];
    item.judgment = { decision: 'error', errorType: 'missing', memo: '', actionDone: true, judgedBy: '다른약사', judgedAt: NOW, ...patch };
    item.version += 1;
    this.push({ type: 'inspection.judged', inspection: { ...item } });
  }

  setDevice(index: number, patch: Json) {
    const device = this.devices[index];
    device.status = this.status(patch);
    this.push({ type: 'device.status', deviceId: device.id, deviceStatus: device.status });
  }

  setMasking(index: number, maskingStatus: string) {
    const device = this.devices[index];
    device.status = { ...device.status as Json, maskingStatus };
    this.push({ type: 'masking.status', deviceId: device.id, status: maskingStatus });
  }

  /** 처리한 저장 요청. 중복 방지 번호 → 보낸 내용 */
  private saved = new Map<string, string>();

  detail(id: string) {
    const item = this.items.find(row => row.id === id);
    if (!item) return null;
    const line = this.items.filter(row => row.deviceId === item.deviceId && koreanDay(row.capturedAt) === koreanDay(item.capturedAt)).sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
    const index = line.indexOf(item);
    return { ...item, prevId: line[index - 1]?.id ?? null, nextId: line[index + 1]?.id ?? null };
  }

  /** 판정 저장. 서버처럼 중복 방지 번호, version, 판정 대상인지를 차례로 본다. */
  save(id: string, body: Json): { status: number; json: unknown } {
    const item = this.items.find(row => row.id === id);
    if (!item) return { status: 404, json: { detail: 'pouch_not_found' } };
    const key = String(body.idempotencyKey);
    const sent = JSON.stringify(body);
    if (this.saved.has(key)) {
      if (this.saved.get(key) !== sent) return { status: 409, json: { detail: 'judgment_idempotency_key_reused' } };
    } else {
      if (item.version !== body.version) return { status: 409, json: { current: { ...item } } };
      if (!reviewable(item)) return { status: 422, json: { detail: 'pouch_not_reviewable' } };
      this.saved.set(key, sent);
      this.judge(item, { decision: body.decision, errorType: body.errorType ?? null, memo: body.memo, actionDone: body.actionDone ?? false, judgedBy: '시험약사' });
    }
    return { status: 200, json: { inspection: { ...item }, unconfirmedCount: this.unconfirmedItems().length } };
  }

  history(params: URLSearchParams) {
    const day = (ago: number) => new Date(Date.parse(this.day) - ago * 86_400_000).toISOString().slice(0, 10);
    const [from, to] = { today: [0, 0], yesterday: [1, 1], '7d': [6, 0], '30d': [29, 0] }[params.get('period') ?? 'today']!.map(day);
    const same = (name: string, value: unknown) => !params.has(name) || params.get(name) === value;
    const rows = this.items
      .filter(item => koreanDay(item.capturedAt) >= from && koreanDay(item.capturedAt) <= to)
      .filter(item => same('deviceId', item.deviceId) && same('aiResult', item.aiResult) && same('decision', item.judgment?.decision) && same('errorType', item.judgment?.errorType))
      .filter(item => params.get('unconfirmedOnly') !== 'true' || (reviewable(item) && !item.judgment))
      .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
    const pageSize = Number(params.get('pageSize') ?? 20);
    const page = Math.min(Number(params.get('page') ?? 1), Math.max(1, Math.ceil(rows.length / pageSize)));
    return { items: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize, range: { from, to } };
  }

  summary() {
    return { day: this.day, pharmacy: this.counts(this.items), devices: this.devices.map(device => ({ deviceId: device.id, ...this.counts(this.items.filter(item => item.deviceId === device.id)) })) };
  }
  unconfirmed(limit: number, afterId: string | null) {
    const all = this.unconfirmedItems();
    const start = afterId ? all.findIndex(item => item.id === afterId) + 1 : 0;
    const items = all.slice(start, start + limit);
    return { items, nextAfterId: start + limit < all.length ? items[items.length - 1].id : null };
  }
  snapshot(limit: number) {
    return {
      lastSeq: this.seq, devices: this.devices, inspections: [...this.items].sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)).slice(0, limit),
      unconfirmedCount: this.unconfirmedItems().length, summary: this.summary(), unconfirmed: this.unconfirmed(20, null),
    };
  }
  page(afterSeq: number, limit: number) {
    const events = this.events.filter(event => event.seq > afterSeq).slice(0, limit);
    const nextSeq = events.length ? events[events.length - 1].seq : afterSeq;
    return { events, nextSeq, hasMore: nextSeq < this.seq && events.length === limit };
  }
}

/** 흉내 낸 계정. 두 번째는 다른 사람이 로그인하는 경우에 쓴다. */
const accounts: Record<string, { id: string; name: string }> = { 'tester@example.com': { id: 'u-1', name: '시험약사' }, 'second@example.com': { id: 'u-2', name: '둘째약사' } };

interface Options { pharmacies?: typeof ph1[]; role?: string }
interface Call { method: string; path: string; search: string; body: unknown; contentType: string | null }

/** 흉내 낸 백엔드. 로그인 상태는 여기서 들고 있어 새로고침해도 남는다(쿠키 역할). override로 응답을 바꾼다. context를 넘기면 여러 탭이 로그인을 함께 쓴다. */
export async function fakeServer(page: Page | BrowserContext, { pharmacies = [ph1], role = 'manager' }: Options = {}) {
  const server = {
    signedIn: false,
    /** 지금 로그인한 사람 */
    email: 'tester@example.com',
    selected: null as string | null,
    calls: [] as Call[],
    override: {} as Record<string, ((route: Route) => Promise<void>) | undefined>,
    feeds: { [ph1.id]: new FakeFeed(ph1.id, ['조제실 장비']), [ph2.id]: new FakeFeed(ph2.id, ['둘째 장비']) },
    /** 약국 데이터 응답만 바꾼다. 이름은 snapshot·events·summary·unconfirmed, inspections(이력)·inspections/ID·inspections/ID/judgment */
    feedOverride: {} as Record<string, ((route: Route) => Promise<void>) | undefined>,
    /** 실시간 검수 요청을 보낸 순서대로. 예: "events?afterSeq=3&limit=100" */
    feedCalls: (name = '') => server.calls.flatMap(call => call.path.split('/inspection-feed/')[1] ? [call.path.split('/inspection-feed/')[1] + call.search] : []).filter(call => call.startsWith(name)),
  };
  const session = () => {
    const pharmacy = pharmacies.find(item => item.id === server.selected) ?? null;
    return { user: { ...accounts[server.email], email: server.email, role: pharmacy ? role : 'pharmacist' }, pharmacies, pharmacy };
  };
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const key = `${request.method()} ${path}`;
    server.calls.push({ method: request.method(), path, search: url.search, body: request.postData() ? request.postDataJSON() : null, contentType: await request.headerValue('content-type') });
    const custom = server.override[key];
    if (custom) return custom(route);
    const inPharmacy = /^\/api\/v1\/pharmacies\/([^/]+)\/(.+)$/.exec(path);
    if (inPharmacy) {
      const [, id, rest] = inPharmacy;
      const name = rest.replace('inspection-feed/', '');
      const changed = server.feedOverride[name];
      if (changed) return changed(route);
      if (!server.signedIn) return fail(route, 401, 'authentication_required');
      if (server.selected !== id) return fail(route, 403, 'pharmacy_not_selected');
      const feed = server.feeds[id];
      const number = (key: string, otherwise: number) => Number(url.searchParams.get(key) ?? otherwise);
      switch (name) {
        case 'snapshot': return route.fulfill({ json: feed.snapshot(number('limit', 20)) });
        case 'events': return number('afterSeq', 0) > feed.seq ? fail(route, 409, 'inspection_feed_cursor_ahead') : route.fulfill({ json: feed.page(number('afterSeq', 0), number('limit', 100)) });
        case 'summary': return route.fulfill({ json: feed.summary() });
        case 'unconfirmed': return route.fulfill({ json: feed.unconfirmed(number('limit', 50), url.searchParams.get('afterId')) });
        case 'inspections': return route.fulfill({ json: feed.history(url.searchParams) });
      }
      if (/\/images\/(top|bottom)$/.test(rest)) return route.fulfill({ contentType: 'image/png', body: png });
      const [, pouchId, judgment] = /^inspections\/([^/]+)(\/judgment)?$/.exec(rest) ?? [];
      if (judgment) return route.fulfill(feed.save(pouchId, request.postDataJSON()));
      const detail = pouchId && feed.detail(pouchId);
      return detail ? route.fulfill({ json: detail }) : fail(route, 404, pouchId ? 'pouch_not_found' : 'unexpected_request');
    }
    switch (key) {
      case 'POST /api/v1/auth/session':
        server.signedIn = true;
        server.email = request.postDataJSON().email;
        server.selected = pharmacies.length === 1 ? pharmacies[0].id : null;
        return route.fulfill({ json: session() });
      case 'GET /api/v1/auth/session':
        return server.signedIn ? route.fulfill({ json: session() }) : fail(route, 401, 'authentication_required');
      case 'PUT /api/v1/auth/session/pharmacy':
        server.selected = request.postDataJSON().pharmacyId;
        return route.fulfill({ json: session() });
      case 'POST /api/v1/auth/logout':
        if (!server.signedIn) return fail(route, 401, 'authentication_required');
        server.signedIn = false;
        return route.fulfill({ status: 204 });
      default:
        return fail(route, 404, 'unexpected_request');
    }
  });
  return server;
}
export type FakeServer = Awaited<ReturnType<typeof fakeServer>>;

export async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('이메일').fill('tester@example.com');
  await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
}

export const popup = (page: Page) => page.getByTestId('alert-popup');
export const problem = (page: Page) => page.getByTestId('feed-problem');
export const feedOf = (server: FakeServer, id = ph1.id) => server.feeds[id];
export const readFailed = (route: Route) => route.abort();

/** 소리를 내지 않고 알림음 횟수만 센다(알림음 한 번 = 두 음). */
export async function countSounds(page: Page) {
  await page.addInitScript(() => {
    const counter = window as unknown as { tones: number };
    counter.tones = 0;
    const create = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function (this: AudioContext) { counter.tones += 1; return create.call(this); };
  });
}
export const sounds = (page: Page) => page.evaluate(() => (window as unknown as { tones: number }).tones / 2);

/** 로그인해서 실시간 검수 화면이 채워질 때까지 간다. prepare로 처음부터 있던 데이터를 넣는다. */
export async function open(page: Page, prepare: (server: FakeServer) => void = () => {}, pharmacies = [ph1], time = NOW) {
  await page.clock.install({ time });
  await countSounds(page);
  const server = await fakeServer(page, { pharmacies });
  prepare(server);
  await signIn(page);
  if (pharmacies.length > 1) await page.getByRole('button', { name: pharmacies[0].name }).click();
  await expect(page.getByTestId('topbar-pharmacy')).toHaveText(pharmacies[0].name);
  // 첫 스냅샷 전에 넣은 약포지는 처음부터 있던 것이 되어 알리지 않는다. 받은 뒤에 시작한다.
  if (!server.feedOverride.snapshot) await expect(page.getByTestId('topbar-unconfirmed')).toHaveText(/^미확인 \d+건$/);
  return server;
}

/** 다음 확인 시각까지 시계를 돌리고, 확인이 count번 끝날 때까지 기다린다. */
export async function poll(page: Page, server: FakeServer, count = 1) {
  for (let i = 0; i < count; i++) {
    const before = server.feedCalls().length;
    await expect(async () => {
      await page.clock.fastForward(3_000);
      await expect.poll(() => server.feedCalls().length, { timeout: 300 }).toBeGreaterThan(before);
    }).toPass({ timeout: 15_000 });
  }
}

export async function expectUnconfirmed(page: Page, count: number) {
  await expect(page.getByTestId('topbar-unconfirmed')).toHaveText(`미확인 ${count}건`);
  await expect(page.getByTestId('summary-unconfirmed')).toHaveText(String(count));
  await expect(page.getByTestId('list-unconfirmed')).toHaveText(String(count));
}

/** cardNameKnown: 검수 이력 카드의 링크 이름이 보이는 글자와 다른 문제만 넘긴다. 태블릿·모바일 화면이라 Codex가 고친다(D-019). 고치면 지운다. */
export async function expectNoLayoutOrAxeProblem(page: Page, { cardNameKnown = false } = {}) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  // 창이 여닫히는 도중에는 글자가 흐려 색 대비가 잠깐 낮게 나온다. 끝이 있는 전환 효과가 끝난 뒤에 검사한다.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter(item => Number.isFinite(item.effect?.getComputedTiming().endTime)).map(item => item.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  const known = (id: string, html: string) => cardNameKnown && id === 'label-content-name-mismatch' && /^<a aria-label="[^"]* 상세 보기"/.test(html);
  expect(violations.flatMap(item => item.nodes.filter(node => !known(item.id, node.html)).map(node => `${item.id}: ${node.html.slice(0, 120)}`))).toEqual([]);
}
