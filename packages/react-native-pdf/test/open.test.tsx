import { createRef } from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { FlipBook, type FlipBookController, type FlipBookProps } from '@foliflip/react-native';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openPdf, PdfError, type OpenPdfOptions } from '../src/index.tsx';
import { play } from '../../react-native/test/native.tsx';
import { closed, hearing, openings, progress } from './phone.ts';

beforeAll(() => void vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
beforeEach(() => {
  openings.length = closed.length = 0;
});

const start = (options?: OpenPdfOptions) => {
  const file = openPdf('/a.pdf', options);
  return { file, phone: openings.at(-1)! };
};
const opened = (options?: OpenPdfOptions, pageCount = 9) => {
  const { file, phone } = start(options);
  phone.done({ pageCount, width: 600, height: 800 });
  return file;
};
const failure = (file: Promise<unknown>) => file.then(() => null, (error) => error);

describe('opening', () => {
  it('gives what FlipBook needs', async () => {
    const pdf = await opened();
    expect([pdf.pageCount, pdf.source.pageCount, pdf.source.pageAspectRatio, hearing()]).toEqual([9, 9, 0.75, 0]);
    await pdf.close();
    expect(closed).toEqual([openings[0]!.id]);
  });
  it('tells the phone how long to wait, and 0 is forever', async () => {
    for (const timeout of [undefined, 5, 0, Infinity, 2 ** 40]) void opened({ timeout });
    expect(openings.map((it) => it.timeout)).toEqual([30000, 5, 0, 0, 0]);
  });
  it.each([
    ['password-needed', 'password-needed', undefined],
    ['server 404', 'server', 404],
    ['connection', 'connection', undefined],
    ['old-system', 'old-system', undefined],
    ['EUNSPECIFIED', 'unknown', undefined],
  ])('fails with a reason: %s', async (code, reason, status) => {
    const { file, phone } = start();
    phone.fail(code);
    const error = await failure(file);
    expect(error).toBeInstanceOf(PdfError);
    expect([error.reason, error.status, error.message, error.cause.code, hearing()]).toEqual([reason, status, `foliflip: could not read the PDF, ${reason}: why`, code, 0]);
  });
  it('tells the progress of its own file, and a mistake of the app does not stop it', async () => {
    const complain = vi.spyOn(console, 'error').mockImplementation(() => {});
    const seen: number[][] = [];
    const { file, phone } = start({ onProgress: (...it) => { seen.push(it); throw new Error('of the app'); } });
    progress('another', 1, 1);
    progress(phone.id, 5, 0);
    phone.done({ pageCount: 1, width: 1, height: 1 });
    expect((await file).pageCount).toBe(1);
    expect([seen, complain.mock.calls.length]).toEqual([[[5, 0]], 1]);
    complain.mockRestore();
  });
  it('stops at once with its signal, and tells the phone', async () => {
    const control = new AbortController();
    const { file, phone } = start({ signal: control.signal });
    control.abort(new Error('mine'));
    expect((await failure(file)).message).toBe('mine');
    expect([closed, hearing()]).toEqual([[phone.id], 0]);
    phone.fail('connection'); // it is late, and nobody hears it
    expect((await failure(openPdf('/b.pdf', { signal: control.signal }))).message).toBe('mine');
    expect(openings).toHaveLength(1);
  });
  it('fails with an AbortError when the signal has no reason, as the ones of older versions', async () => {
    const error = await failure(openPdf('/a.pdf', { signal: { aborted: true } as AbortSignal }));
    expect([error.name, error instanceof PdfError]).toEqual(['AbortError', false]);
  });
});

describe('in the viewer', () => {
  const is = (type: string) => (node: ReactTestInstance) => String(node.type) === type;
  async function show(options?: OpenPdfOptions, props?: FlipBookProps) {
    const pdf = await opened(options);
    const ref = createRef<FlipBookController>();
    let tree!: ReactTestRenderer;
    const all = (source: FlipBookProps) => <FlipBook ref={ref} {...source} {...props} />;
    act(() => void (tree = create(all(pdf.source))));
    act(() => tree.root.findAll((n) => is('View')(n) && n.props.onLayout)[0]!.props.onLayout({ nativeEvent: { layout: { width: 348, height: 700 } } }));
    const pages = (large = false) => tree.root.findAll(is('NativePage')).filter((n) => !!n.props.enlarged === large);
    const page = (index: number) => pages().find((n) => n.props.pageIndex === index)!;
    const tell = (index: number, name: string, nativeEvent: object) => act(() => page(index).props[name]({ nativeEvent }));
    const labels = (label: string) => tree.root.findAll((n) => is('Pressable')(n) && n.props.accessibilityLabel === label);
    const numbers = () => tree.root.findAll((n) => is('Text')(n) && typeof n.props.children === 'number').map((n) => n.props.children);
    const retry = () => tree.root.findAll((n) => is('Pressable')(n) && n.findAll((t) => is('Text')(t) && t.props.children === 'Try again').length > 0);
    return { ref, tree, pdf, pages, page, tell, labels, numbers, retry, swap: (source: FlipBookProps) => act(() => tree.update(all(source))) };
  }

  it('shows the number until the picture arrives, and says which page is open', async () => {
    const v = await show();
    expect(v.pages().map((n) => [n.props.pageIndex, n.props.open])).toEqual([[0, true], [1, false]]);
    expect(v.numbers()).toEqual([1, 2]);
    v.tell(0, 'onDrawn', { width: 600, height: 800 });
    expect(v.numbers()).toEqual([2]);
    v.tell(0, 'onRead', { words: ' Hello\n', links: '[]' });
    expect(v.tree.root.findAll((n) => is('View')(n) && n.props.accessibilityLabel === 'Hello')).toHaveLength(1);
  });
  it('offers to try again a page that fails, and tells onError', async () => {
    const onError = vi.fn();
    const v = await show({}, { onError });
    const before = v.page(0);
    v.tell(0, 'onFailed', { reason: 'invalid-file', message: 'page 1' });
    expect(onError.mock.calls[0]![0]).toMatchObject({ pageIndex: 0, error: { name: 'PdfError', reason: 'invalid-file' } });
    expect(v.numbers()).toContain(1);
    // Over the picture, that would take the touches of the button.
    const order = v.tree.root.findAll((n) => n === v.retry()[0] || is('NativePage')(n));
    expect(order.indexOf(v.retry()[0]!)).toBeGreaterThan(order.indexOf(v.page(0)));
    act(() => v.retry()[0]!.props.onPress());
    expect([v.retry().length, v.page(0) === before]).toEqual([0, false]);
  });
  it('tries again by itself when the reader gets to the page', async () => {
    const v = await show({}, { onError: () => {} });
    v.tell(1, 'onFailed', { reason: 'unknown', message: '' });
    expect(v.retry()).toHaveLength(1);
    act(() => v.ref.current!.goTo(1, { animate: false }));
    expect(v.retry()).toHaveLength(0);
  });
  it('puts the links on the page, also when it is centered in the sheet', async () => {
    const onLinkTap = vi.fn();
    const v = await show({ onLinkTap });
    v.tell(0, 'onDrawn', { width: 800, height: 800 });
    v.tell(0, 'onRead', { words: '', links: JSON.stringify([
      { to: 'https://a.pe/', lines: [[0, 0, 0.5, 0.1], [0, 0.1, 0.2, 0.2]] },
      { to: 5, lines: [[0, 0.5, 1, 1]] },
    ]) });
    expect(v.labels('https://a.pe/').map((n) => n.props.accessible)).toEqual([true, false]);
    const box = v.labels('#6')[0]!.parent!.parent!.props.style[1];
    expect([box.left, box.top, box.width, box.height]).toEqual(['0%', '12.5%', '100%', '75%']);
    act(() => v.labels('https://a.pe/')[1]!.props.onPress());
    expect(onLinkTap.mock.calls).toEqual([[{ href: 'https://a.pe/', pageIndex: 0 }]]);
    act(() => v.labels('#6')[0]!.props.onPress());
    act(() => play(2));
    expect(v.ref.current!.pageIndex).toBe(5);
  });
  it('leaves out the links that nobody would open', async () => {
    const v = await show();
    v.tell(0, 'onDrawn', { width: 600, height: 800 });
    v.tell(0, 'onRead', { words: '', links: '[{"to":"https://a.pe/","lines":[[0,0,1,0.5]]},{"to":1,"lines":[[0,0.5,1,1]]}]' });
    expect([v.labels('https://a.pe/').length, v.labels('#2').length]).toEqual([0, 1]);
  });
  it('leaves the links out with links: false', async () => {
    const v = await show({ links: false });
    v.tell(0, 'onDrawn', { width: 600, height: 800 });
    v.tell(0, 'onRead', { words: 'a', links: '[{"to":1,"lines":[[0,0,1,1]]}]' });
    expect(v.labels('#2')).toEqual([]);
  });
  it('draws only the enlarged page larger, and lets it go', async () => {
    const v = await show();
    const press = (label: string) => act(() => v.labels(label)[0]!.props.onPress());
    expect(v.pages(true)).toHaveLength(0);
    press('Zoom in');
    act(() => play(1));
    expect(v.pages(true).map((n) => n.props.pageIndex)).toEqual([0]);
    press('Zoom out');
    act(() => play(1));
    expect(v.pages(true)).toHaveLength(0);
  });
  it('begins from nothing with another file', async () => {
    const v = await show();
    v.tell(0, 'onDrawn', { width: 600, height: 800 });
    const other = await opened();
    v.swap(other.source);
    expect([v.numbers(), v.page(0).props.file]).toEqual([[1, 2], openings[1]!.id]);
  });
});
