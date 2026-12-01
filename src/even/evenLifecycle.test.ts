import { afterEach, describe, expect, it, vi } from 'vitest';
import { measureTextWrap } from '@evenrealities/pretext';
import { DeviceConnectType, OsEventTypeList, Text_ItemEvent, type DeviceStatus, type EvenHubEvent, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk';
import { bindEvenInput } from './evenInput';
import { createEvenDisplay, frameForState } from './evenDisplay';
import { initialState, movePage, showConnecting, showListening, showPages } from '../state';
import { initialRuntimeStatus } from '../runtimeStatus';
import { ConversationInput } from '../conversationInput';

vi.mock('@evenrealities/even_hub_sdk', async original => ({
  ...await original<typeof import('@evenrealities/even_hub_sdk')>(), waitForEvenAppBridge: vi.fn()
}));
const settings = { gatewayUrl: '', authValue: '' };
const state = initialState(true, settings, initialRuntimeStatus(true), {
  appVersion: 'test', currentSettings: settings, lastGlassesInputEvent: null, lastGatewayRequest: null, lastError: null
});
afterEach(() => vi.clearAllMocks());

describe('Even lifecycle and answer surface', () => {
  it('advances and returns through the actual header swipe binding while listening', async () => {
    let receive!: (event: EvenHubEvent) => void;
    const startup = vi.fn().mockResolvedValue(0);
    const upgrade = vi.fn().mockResolvedValue(true);
    vi.mocked(waitForEvenAppBridge).mockResolvedValue({
      createStartUpPageContainer: startup,
      textContainerUpgrade: upgrade,
      onEvenHubEvent: (handler: typeof receive) => { receive = handler; return vi.fn(); },
      onDeviceStatusChanged: () => vi.fn()
    } as any);
    const display = (await createEvenDisplay())!;
    const [{ containerID, containerName }] = startup.mock.calls[0][0].textObject
      .filter((container: { isEventCapture: number }) => container.isEventCapture === 1);
    expect(containerName).toBe('title');

    const first = 'The note at the door led to a chair by the window. '.repeat(4);
    const ending = 'The last note was under the lamp.';
    const reply = first + ending;
    let current = showListening(showPages(state, {
      request_id: 'r', title: 'Answer', pages: [reply],
      source: 'chat-orchestrator', raw_length: reply.length
    }));
    const start = vi.fn();
    const stop = vi.fn();
    let render = display.render(current);
    const input = new ConversationInput({
      state: () => current, busy: () => true, start, stop,
      movePage: delta => { current = movePage(current, delta); render = display.render(current); },
      canExit: () => false, home: vi.fn(), exit: vi.fn(), message: vi.fn()
    });
    const binding = await bindEvenInput({
      onInput: event => { if (event.mappedAction) input.handle(event.mappedAction); },
      onPcm: vi.fn(), onExit: vi.fn(), onOverlayChanged: vi.fn()
    });
    await render;
    receive({ textEvent: new Text_ItemEvent({ containerID, containerName, eventType: OsEventTypeList.SCROLL_BOTTOM_EVENT }) });
    await render;
    expect(upgrade).toHaveBeenCalledWith(expect.objectContaining({ containerName: 'title', content: 'Listening... 2/2' }));
    expect(upgrade.mock.calls.filter(([item]) => item.containerName === 'body').at(-1)?.[0].content)
      .toMatch(/was under the lamp\.$/);
    receive({ textEvent: new Text_ItemEvent({ containerID, containerName, eventType: OsEventTypeList.SCROLL_TOP_EVENT }) });
    await render;
    expect(current.pageIndex).toBe(0);
    expect(start).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
    binding?.dispose();
  });

  it.each(['W'.repeat(220), Array.from({ length: 8 }, (_, i) => `Item ${i + 1}`).join('\n')])(
    'makes even a short but tall reply fit in the non-scrolling answer box',
    raw => {
      let answer = showPages(state, {
        request_id: 'r', title: 'Answer', pages: [raw],
        source: 'chat-orchestrator', raw_length: raw.length
      });
      const pages = answer.response!.pages;
      expect(pages.length).toBeGreaterThan(1);
      expect(pages.join('').replace(/\s/g, '')).toBe(raw.replace(/\s/g, ''));
      for (const page of pages) {
        expect(measureTextWrap(frameForState(answer).body, 528).height).toBeLessThanOrEqual(156);
        expect(frameForState(answer).body).toBe(page);
        answer = movePage(answer, 1);
      }
    }
  );

  it.each([
    'Project recommendations: architecture, implementation, verification, deployment, maintenance, and follow-up actions',
    'Project recommendations\nArchitecture\nImplementation\nVerification'
  ])('keeps the stopped answer header short and the page counter visible', async title => {
    const startup = vi.fn().mockResolvedValue(0);
    const upgrade = vi.fn().mockResolvedValue(true);
    vi.mocked(waitForEvenAppBridge).mockResolvedValue({
      createStartUpPageContainer: startup,
      textContainerUpgrade: upgrade
    } as any);
    const display = (await createEvenDisplay())!;
    const answer = movePage(showPages(state, {
      request_id: 'r', title, pages: ['First page.', 'Second page.'],
      source: 'chat-orchestrator', raw_length: 24
    }), 1);
    await display.render({ ...answer, homeMessage: 'Stopped.' });
    const header = startup.mock.calls[0][0].textObject.find((item: { containerName: string }) => item.containerName === 'title');
    const renderedTitle = upgrade.mock.calls.find(([item]) => item.containerID === header.containerID)?.[0].content;
    expect(header.isEventCapture).toBe(1);
    expect(renderedTitle).toMatch(/^Project recommendations[^\n]* 2\/2$/);
    expect(measureTextWrap(renderedTitle, header.width).lineCount).toBe(1);
    expect(answer.response!.title).toBe(title);
  });

  it('keeps the tail of a gateway page scrollable while listening for a follow-up', () => {
    const longPage = 'The next detail should stay visible when you keep scrolling. '.repeat(4) + 'Final detail.';
    const nextPage = 'The next gateway page.';
    const answer = showPages(state, {
      request_id: 'r', title: 'Answer', pages: [longPage, nextPage],
      source: 'chat-orchestrator', raw_length: longPage.length + nextPage.length
    });
    const first = frameForState(answer);
    const secondPage = showListening(movePage(answer, 1), 'follow up');
    const second = frameForState(secondPage);
    expect(first.title).toBe('Answer 1/3');
    expect(second.title).toBe('Listening... 2/3');
    expect(first.body.length).toBeLessThanOrEqual(220);
    expect(second.body.length).toBeLessThanOrEqual(220);
    expect(first.body + ' ' + second.body).toBe(longPage);
    expect(frameForState(movePage(secondPage, 1)).body).toBe(nextPage);
  });

  it('fits text after display formatting without changing the phone text or splitting emoji', () => {
    const raw = '…'.repeat(73) + '🧪…' + 'x'.repeat(20);
    const answer = showPages(state, {
      request_id: 'r', title: 'Answer', pages: [raw],
      source: 'chat-orchestrator', raw_length: raw.length
    });
    expect(answer.response!.pages).toEqual(['…'.repeat(73) + '🧪', '…' + 'x'.repeat(20)]);
    expect(frameForState(answer).body).toBe('.'.repeat(219));
    expect(frameForState(movePage(answer, 1)).body).toBe('...' + 'x'.repeat(20));
  });

  it('retains a scrollable answer/index during rearm and live transcript without implying listening early', () => {
    let next = showPages(state, { request_id: 'r', title: 'Answer', pages: ['first', 'second', 'third'], source: 'chat-orchestrator', raw_length: 16 });
    next = movePage(next, 1); next = showConnecting(next);
    expect(frameForState(next)).toMatchObject({ title: 'Connecting... 2/3', body: 'second' });
    next = movePage(next, 1); next = showListening(next, 'follow up');
    expect(frameForState(next)).toMatchObject({ title: 'Listening... 3/3', body: 'third', help: 'follow up' });
    next = movePage(next, 1); expect(next.pageIndex).toBe(0);
    next = showPages(next, { ...next.response!, pages: ['new answer'] });
    expect(frameForState(next)).toMatchObject({ title: 'Answer 1/1', body: 'new answer' });
  });

  it('does not return a ready display when startup page acknowledgement fails', async () => {
    vi.mocked(waitForEvenAppBridge).mockResolvedValue({ createStartUpPageContainer: vi.fn(async () => 1) } as any);
    expect(await createEvenDisplay()).toBeNull();
  });

  it('serializes display updates and coalesces queued frames so stale listening cannot overwrite stopped', async () => {
    let release!: (value: boolean) => void;
    const pending = new Promise<boolean>(resolve => { release = resolve; });
    const upgrade = vi.fn().mockReturnValueOnce(pending).mockResolvedValue(true);
    vi.mocked(waitForEvenAppBridge).mockResolvedValue({ createStartUpPageContainer: vi.fn(async () => 0), textContainerUpgrade: upgrade } as any);
    const display = (await createEvenDisplay())!;
    const first = display.render(showListening(state)); await Promise.resolve(); await Promise.resolve();
    const skipped = display.render(showConnecting(state));
    const last = display.render({ ...state, screen: 'stopping' });
    expect(upgrade).toHaveBeenCalledTimes(3);
    release(true); await Promise.all([first, skipped, last]);
    expect(upgrade).toHaveBeenCalledTimes(6);
    expect(upgrade.mock.calls[3][0].content).toBe('Stopping microphone...');
  });

  it('forwards boolean mic acknowledgements, handles disconnect/exit, and preserves protobuf zero and audio input', async () => {
    let input!: (event: EvenHubEvent) => void;
    let status!: (event: DeviceStatus) => void;
    const unsubscribe = vi.fn(); const unsubscribeStatus = vi.fn();
    const microphone = vi.fn(async () => false);
    vi.mocked(waitForEvenAppBridge).mockResolvedValue({
      audioControl: microphone,
      onEvenHubEvent: (fn: typeof input) => { input = fn; return unsubscribe; },
      onDeviceStatusChanged: (fn: typeof status) => { status = fn; return unsubscribeStatus; }
    } as any);
    const handlers = { onInput: vi.fn(), onPcm: vi.fn(), onExit: vi.fn(), onOverlayChanged: vi.fn() };
    const binding = (await bindEvenInput(handlers))!;
    expect(await binding.setMicrophoneEnabled(true)).toBe(false);
    input({ audioEvent: { audioPcm: new Uint8Array([1]) } } as any);
    expect(handlers.onInput).not.toHaveBeenCalled(); expect(handlers.onPcm).toHaveBeenCalledTimes(1);
    input({ sysEvent: {} } as any); expect(handlers.onInput.mock.calls[0][0].mappedAction).toBe('press');
    input({ textEvent: { eventType: OsEventTypeList.SCROLL_BOTTOM_EVENT } } as any);
    expect(handlers.onInput.mock.calls[1][0].mappedAction).toBe('down');
    input({ sysEvent: { eventType: OsEventTypeList.FOREGROUND_EXIT_EVENT } } as any);
    status({ connectType: DeviceConnectType.Disconnected } as DeviceStatus);
    status({ connectType: DeviceConnectType.ConnectionFailed } as DeviceStatus);
    expect(handlers.onExit).toHaveBeenCalledTimes(2);
    expect(handlers.onOverlayChanged).toHaveBeenCalledWith(false);
    binding.dispose(); expect(unsubscribe).toHaveBeenCalled(); expect(unsubscribeStatus).toHaveBeenCalled();
  });
});

it.each([true, false, 'reject', 'unsupported', 'timeout'] as const)('handles %s host shutdown using the root-page API', async result => {
  vi.useFakeTimers();
  const shutdown = vi.fn();
  if (result === 'reject') shutdown.mockRejectedValue(new Error('bridge'));
  else if (result === 'timeout') shutdown.mockReturnValue(new Promise(() => {}));
  else shutdown.mockResolvedValue(result);
  vi.mocked(waitForEvenAppBridge).mockResolvedValue({
    onEvenHubEvent: () => () => {}, onDeviceStatusChanged: () => () => {},
    ...(result === 'unsupported' ? {} : { shutDownPageContainer: shutdown })
  } as any);
  const binding = (await bindEvenInput({ onInput: vi.fn(), onPcm: vi.fn(), onExit: vi.fn(), onOverlayChanged: vi.fn() }))!;
  const first = binding.requestExit(); const duplicate = binding.requestExit();
  await vi.runAllTimersAsync();
  expect(await first).toBe(result === true ? 'requested' : result === 'unsupported' ? 'unsupported' : 'failed');
  expect(await duplicate).toBe(await first);
  if (result !== 'unsupported') {
    expect(shutdown).toHaveBeenCalledExactlyOnceWith(1);
  }
  if (result === 'timeout') {
    expect(await binding.requestExit()).toBe('failed');
    expect(shutdown).toHaveBeenCalledTimes(1);
  }
  binding.dispose();
  expect(vi.getTimerCount()).toBe(0); vi.useRealTimers();
});
