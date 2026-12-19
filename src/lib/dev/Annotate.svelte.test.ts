import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createRawSnippet, hydrate, unmount } from 'svelte';
import { page, userEvent, type Locator } from 'vitest/browser';
import Layout from '../../routes/+layout.svelte';
import AnnotateFixture from './AnnotateFixture.svelte';
import serverRendered from './annotate-fixture.ssr.txt?raw';
import { mountAnnotate } from './mount';

const SHORTCUT = '{Alt>}{Shift>}{KeyA}{/Shift}{/Alt}';
const FIXTURE = 'src/lib/dev/AnnotateFixture.svelte';

const onaction = vi.fn<(name: string) => void>();
let removeTool: () => void;

const toggle = () => page.getByRole('button', { name: 'Annotate' });
const copy = () => page.getByRole('button', { name: 'Copy', exact: true });
const noteField = () => page.getByRole('textbox', { name: /^Note on/ });
const shadow = () => document.querySelector('suede-annotate')!.shadowRoot!;
const outline = () => shadow().querySelector<HTMLElement>('[popover="manual"]')!;

function element(selector: string): Element {
	const found = document.querySelector(selector);
	if (!found) throw new Error(`The fixture has no element matching ${selector}`);
	return found;
}

/** `toHaveFocus` reads `document.activeElement`, which stops at the shadow host. */
async function expectFocus(control: Locator) {
	await expect.poll(() => shadow().activeElement).toBe(control.element());
}

async function annotate(target: Element, note: string) {
	// `force` because Playwright otherwise waits for a disabled button to become enabled.
	await userEvent.click(target, { force: true });
	await userEvent.fill(noteField(), note);
	await page.getByRole('button', { name: 'Save note' }).click();
}

function stubClipboard() {
	return vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
}

beforeEach(() => {
	sessionStorage.clear();
	onaction.mockClear();
	render(AnnotateFixture, { onaction });
	removeTool = mountAnnotate();
});

afterEach(() => {
	removeTool();
	vi.restoreAllMocks();
});

describe('annotate tool', () => {
	it('outlines the hovered element and labels it with its tag and file:line', async () => {
		await toggle().click();
		await userEvent.hover(element('h1'));

		await expect.poll(() => outline().textContent?.trim()).toBe(`<h1> ${FIXTURE}:10`);
		expect(outline().matches(':popover-open')).toBe(true);
	});

	it('copies two notes with the line and column of each opening tag', async () => {
		const writeText = stubClipboard();
		await toggle().click();
		await annotate(element('h1'), 'make this larger');
		await annotate(element('main > p'), 'say more');
		await copy().click();

		await expect.element(page.getByRole('status')).toHaveTextContent('Copied 2 notes');
		const markdown = writeText.mock.calls[0][0];
		expect(markdown).toContain(
			`## 1. make this larger\n- Element: \`<h1>\` "Fixture page"\n- Source: \`${FIXTURE}:10:2\``
		);
		expect(markdown).toContain(
			`## 2. say more\n- Element: \`<p>\` "A paragraph."\n- Source: \`${FIXTURE}:11:2\``
		);
		expect(markdown.split(`- Route: \`${location.pathname}\``)).toHaveLength(3);
	});

	it('gives a component element its own source and where the page uses it', async () => {
		const writeText = stubClipboard();
		await toggle().click();
		await annotate(element('.fixture-button'), 'quieter');
		await copy().click();

		await expect
			.poll(() => writeText.mock.calls[0]?.[0])
			.toContain(
				`- Source: \`src/lib/dev/AnnotateFixtureButton.svelte:7:1\`\n- Used in: \`<AnnotateFixtureButton>\` at \`${FIXTURE}:12:2\``
			);
		expect(writeText.mock.calls[0][0]).not.toMatch(/svelte-[a-z0-9]+`/);
	});

	it('gives the right lines on a server-rendered page to elements that follow a component', async () => {
		const writeText = stubClipboard();
		const container = document.body.appendChild(document.createElement('div'));
		container.innerHTML = serverRendered;
		const hydrated = hydrate(AnnotateFixture, { target: container, props: { onaction } });

		await toggle().click();
		for (const selector of ['.fixture-button', 'a', 'form', 'form button', 'button:disabled']) {
			await annotate(container.querySelector(selector)!, selector);
		}
		await copy().click();
		await expect.element(page.getByRole('status')).toHaveTextContent('Copied 5 notes');
		await unmount(hydrated);
		container.remove();

		const locations = writeText.mock.calls[0][0].match(/^- (Source|Used in|Inside): .*/gm);
		expect(locations).toEqual([
			'- Source: `src/lib/dev/AnnotateFixtureButton.svelte:7:1`',
			`- Used in: \`<AnnotateFixtureButton>\` at \`${FIXTURE}:12:2\``,
			`- Source: \`${FIXTURE}:13:2\``,
			`- Source: \`${FIXTURE}:14:2\``,
			`- Source: \`${FIXTURE}:20:3\``,
			`- Source: \`${FIXTURE}:22:2\``
		]);
	});

	it('gives {@html} content its text, a matching selector and the ancestor it is inside', async () => {
		const writeText = stubClipboard();
		const emphasis = element('section em');
		await toggle().click();
		await annotate(emphasis, 'drop the emphasis');
		await copy().click();

		await expect
			.poll(() => writeText.mock.calls[0]?.[0])
			.toContain(`- Element: \`<em>\` "html"\n- Inside: \`${FIXTURE}:24:2\``);
		const selector = /- Selector: `(.+)`/.exec(writeText.mock.calls[0][0])![1];
		expect(document.querySelectorAll(selector)).toHaveLength(1);
		expect(element(selector)).toBe(emphasis);
	});

	it('annotates links, submit buttons and disabled buttons without triggering them', async () => {
		const controls = ['main > a', 'form button', 'main > button:disabled'];
		await toggle().click();
		for (const control of controls) await annotate(element(control), `about ${control}`);

		await expect.element(page.getByRole('listitem').nth(2)).toBeInTheDocument();
		expect(onaction).not.toHaveBeenCalled();
		expect(location.hash).toBe('');

		await toggle().click();
		await userEvent.click(element('form button'));
		await userEvent.click(element('main > .fixture-button'));
		expect(onaction.mock.calls).toEqual([['submit'], ['button']]);
	});

	it('leaves every key but the shortcut to the app while off', async () => {
		const seen: string[] = [];
		const record = (event: KeyboardEvent) => seen.push(event.code);
		window.addEventListener('keydown', record);
		await userEvent.keyboard('{Escape}{Enter}{ArrowDown}{KeyA}');
		window.removeEventListener('keydown', record);

		expect(seen).toEqual(['Escape', 'Enter', 'ArrowDown', 'KeyA']);
	});

	it('keeps what is typed in a note from the app', async () => {
		const appShortcut = vi.fn();
		window.addEventListener('keydown', appShortcut);
		await toggle().click();
		await userEvent.click(element('h1'));
		await userEvent.type(noteField(), 'jk');
		window.removeEventListener('keydown', appShortcut);

		await expect.element(noteField()).toHaveValue('jk');
		expect(appShortcut).not.toHaveBeenCalled();
	});

	it('works by keyboard alone', async () => {
		const writeText = stubClipboard();
		await userEvent.keyboard(SHORTCUT);
		await expect.element(toggle()).toHaveAttribute('aria-pressed', 'true');
		await userEvent.hover(element('h1'));
		await userEvent.keyboard('{ArrowRight}{ArrowUp}{ArrowDown}{ArrowRight}{ArrowLeft}{Enter}');
		await expectFocus(noteField());
		await userEvent.keyboard('by keyboard');
		await userEvent.tab();
		await userEvent.keyboard('{Enter}');
		await expect.element(page.getByRole('listitem')).toHaveTextContent('by keyboard');

		(copy().element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await expect.poll(() => writeText.mock.calls[0]?.[0]).toContain('"Fixture page"');
	});

	it('annotates the outlined element on Enter when the toggle has focus', async () => {
		await toggle().click();
		await userEvent.hover(element('h1'));
		await expectFocus(toggle());
		await userEvent.keyboard('{Enter}');

		await expectFocus(noteField());
		await expect.element(toggle()).toHaveAttribute('aria-pressed', 'true');
	});

	it('drops the draft on Escape, then leaves the mode, and leaves an app dialog open', async () => {
		const dialog = element('main dialog') as HTMLDialogElement;
		dialog.showModal();
		await userEvent.keyboard(SHORTCUT);
		await userEvent.click(element('dialog p'));
		await userEvent.keyboard('never mind{Escape}');
		await expect.element(noteField()).not.toBeInTheDocument();
		expect(outline().matches(':popover-open')).toBe(true);

		await userEvent.keyboard('{Escape}');
		await expect.poll(() => outline().matches(':popover-open')).toBe(false);
		expect(dialog.open).toBe(true);
		expect(sessionStorage.length).toBe(0);
	});

	it('annotates an element inside an open modal dialog', async () => {
		const dialog = element('main dialog') as HTMLDialogElement;
		dialog.showModal();
		await userEvent.keyboard(SHORTCUT);
		await annotate(element('dialog p'), 'shorter');
		dialog.close();

		await expect.element(page.getByRole('listitem')).toHaveTextContent('shorter');
		await expect.element(copy()).toBeEnabled();
	});

	it('keeps a note on a popover that closes when the editor opens', async () => {
		const writeText = stubClipboard();
		await userEvent.click(element('[popovertarget]'));
		await toggle().click();
		(element('#fixture-popover') as HTMLElement).showPopover();
		await annotate(element('#fixture-popover span'), 'wider');
		await copy().click();

		await expect.poll(() => writeText.mock.calls[0]?.[0]).toContain('"In the popover"');
	});

	it('keeps notes and leaves one toolbar after the layout is replaced', async () => {
		await toggle().click();
		await annotate(element('h1'), 'survives');
		removeTool();
		removeTool = () => {};

		const children = createRawSnippet(() => ({ render: () => '<p>page</p>' }));
		const replaced = render(Layout, { children });
		await replaced.unmount();
		render(Layout, { children });

		await expect.element(page.getByRole('listitem')).toHaveTextContent('survives');
		expect(document.querySelectorAll('suede-annotate')).toHaveLength(1);
		await expect.element(toggle()).toHaveAttribute('aria-pressed', 'false');
	});

	it('offers the markdown to copy by hand when the clipboard refuses', async () => {
		vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
		await toggle().click();
		await annotate(element('h1'), 'make this larger');
		await copy().click();

		const field = page.getByRole('textbox', { name: /Copy this text by hand/ });
		await expectFocus(field);
		const textarea = field.element() as HTMLTextAreaElement;
		expect(textarea.readOnly).toBe(true);
		expect(textarea.value).toContain('## 1. make this larger');
		expect(textarea.selectionEnd - textarea.selectionStart).toBe(textarea.value.length);
		await expect.element(page.getByRole('status')).toHaveTextContent('Copy failed');
		await expect.element(page.getByRole('listitem')).toBeInTheDocument();
	});

	it('deletes one note, then clears the rest', async () => {
		await toggle().click();
		await annotate(element('h1'), 'first');
		await annotate(element('main > p'), 'second');
		await page.getByRole('button', { name: 'Delete note 1: first' }).click();
		await expect.element(page.getByRole('listitem')).toHaveTextContent('1. second');

		await page.getByRole('button', { name: 'Clear' }).click();
		await expect.element(page.getByRole('listitem')).not.toBeInTheDocument();
		await expect.element(copy()).toBeDisabled();
		await expectFocus(toggle());
	});

	it('looks the same when the app restyles every button', async () => {
		const look = () => {
			const { color, backgroundColor, padding, fontSize } = getComputedStyle(toggle().element());
			return { color, backgroundColor, padding, fontSize };
		};
		const before = look();
		const style = document.createElement('style');
		style.textContent =
			'button, body > * { all: unset !important; color: red !important; font-size: 40px !important; }';
		document.head.appendChild(style);
		const after = look();
		style.remove();

		expect(after).toEqual(before);
	});
});
