<!--
@component
Dev-only. Point at elements in the running app, write a note on each, and copy the notes as
markdown for a coding agent. `mount.ts` puts it in a shadow root, so its colours are its own.
-->
<svelte:options css="injected" />

<script lang="ts">
	import { tick } from 'svelte';
	import {
		describeElement,
		leadLocation,
		locate,
		toMarkdown,
		type ElementDetails,
		type Note
	} from './annotate';

	const { host }: { host: HTMLElement } = $props();

	const STORAGE_KEY = 'suede-annotate-notes';

	let on = $state(false);
	let target = $state.raw<Element | null>(null);
	let pressed: Element | null = null;

	let notes = $state.raw<Note[]>(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]'));
	/** What the open editor is about. Captured on choosing, since the element may go away. */
	let draft = $state.raw<ElementDetails>();
	let draftText = $state('');
	/** The markdown to copy by hand, once the clipboard has refused it. */
	let manualCopy = $state<string>();
	let status = $state.raw({ message: '' });

	let toggleButton: HTMLButtonElement;
	let outline: HTMLDivElement;
	let editor: HTMLDialogElement;
	let noteField: HTMLTextAreaElement;
	let manualField = $state<HTMLTextAreaElement>();
	let noteList = $state<HTMLOListElement>();

	const box = $state({ top: 0, left: 0, width: 0, height: 0 });
	let labelWidth = $state(0);
	let labelHeight = $state(0);
	let viewportWidth = $state(0);
	let viewportHeight = $state(0);

	const targetLabel = $derived(target ? { tag: target.localName, place: placeOf(target) } : null);
	const labelLeft = $derived(Math.max(0, Math.min(box.left, viewportWidth - labelWidth)));
	const labelTop = $derived.by(() => {
		if (box.top >= labelHeight) return box.top - labelHeight;
		const below = box.top + box.height;
		return below + labelHeight <= viewportHeight ? below : 0;
	});

	function placeOf(element: Element): string {
		const places = locate(element);
		const location = leadLocation(places);
		if (!location) return 'no source location';
		return `${places.inside ? 'inside ' : ''}${location.file}:${location.line}`;
	}

	function announce(message: string) {
		status = { message };
	}

	function setNotes(next: Note[]) {
		notes = next;
		manualCopy = undefined;
		sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
	}

	function toggle() {
		on = !on;
		pressed = null;
		setTarget(on ? startingElement() : null);
	}

	/** The element under the pointer, else the app's focused one, else the first on the page. */
	function startingElement(): Element | null {
		const hovered = Array.from(document.querySelectorAll(':hover')).at(-1);
		for (const candidate of [hovered, document.activeElement]) {
			if (candidate && candidate !== host && document.body.contains(candidate)) {
				if (candidate !== document.body) return candidate;
			}
		}
		return renderedChildren(document.body)[0] ?? null;
	}

	function setTarget(next: Element | null) {
		if (next === target) return;
		target = next;
		measure();
		// Showing it again moves it above any dialog or popover opened since.
		outline.togglePopover(false);
		outline.togglePopover(next !== null);
	}

	function measure() {
		if (!target) return;
		const rect = target.getBoundingClientRect();
		box.top = Math.max(0, rect.top);
		box.left = Math.max(0, rect.left);
		box.width = Math.max(0, Math.min(viewportWidth, rect.right) - box.left);
		box.height = Math.max(0, Math.min(viewportHeight, rect.bottom) - box.top);
	}

	// Scrolling, animation and hot reload all move or remove the target without an event to hear.
	$effect(() => {
		if (!on) return;
		let frame = requestAnimationFrame(function follow() {
			if (target && !target.isConnected) setTarget(null);
			measure();
			frame = requestAnimationFrame(follow);
		});
		return () => cancelAnimationFrame(frame);
	});

	/** Children with a box. One with `display: contents` is replaced by its own children. */
	function renderedChildren(parent: Element): Element[] {
		return Array.from(parent.children).flatMap((child) => {
			if (child === host) return [];
			if (child.checkVisibility()) return [child];
			return getComputedStyle(child).display === 'contents' ? renderedChildren(child) : [];
		});
	}

	function renderedParent(element: Element): Element | null {
		let parent = element.parentElement;
		while (parent && !parent.checkVisibility()) parent = parent.parentElement;
		return parent;
	}

	function neighbour(element: Element, key: string): Element | null | undefined {
		if (key === 'ArrowDown') return renderedChildren(element)[0];
		const parent = renderedParent(element);
		if (key === 'ArrowUp' || !parent) return parent;
		const siblings = renderedChildren(parent);
		return siblings[siblings.indexOf(element) + (key === 'ArrowLeft' ? -1 : 1)];
	}

	function moveTarget(key: string) {
		const next = target ? neighbour(target, key) : startingElement();
		if (!next) return;
		next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		setTarget(next);
	}

	async function openEditor(element: Element) {
		setTarget(element);
		draft = describeElement(element);
		draftText = '';
		await tick();
		editor.showModal();
		noteField.focus();
	}

	function closeEditor() {
		editor.close();
		draft = undefined;
	}

	/** `close` arrives late, after the next element may already have been chosen. */
	function onEditorClose() {
		if (!editor.open) draft = undefined;
	}

	function saveDraft() {
		const note = draftText.trim();
		if (!draft || !note) return;
		setNotes([...notes, { ...draft, note, route: location.pathname }]);
		closeEditor();
		announce('Note saved');
	}

	async function deleteNote(index: number) {
		setNotes(notes.filter((_, other) => other !== index));
		announce('Note deleted');
		await tick();
		const deleteButtons = noteList?.querySelectorAll('button');
		(deleteButtons?.[Math.min(index, deleteButtons.length - 1)] ?? toggleButton).focus();
	}

	function clearNotes() {
		setNotes([]);
		announce('Notes cleared');
		toggleButton.focus();
	}

	async function copyNotes() {
		const markdown = toMarkdown(notes);
		try {
			// Missing over plain http from another device, and the browser may refuse the write.
			await navigator.clipboard.writeText(markdown);
			manualCopy = undefined;
			announce(`Copied ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`);
		} catch {
			manualCopy = markdown;
			announce('Copy failed');
			await tick();
			manualField?.focus();
			manualField?.select();
		}
	}

	function closeManualCopy() {
		manualCopy = undefined;
		toggleButton.focus();
	}

	function hold(event: Event) {
		event.preventDefault();
		event.stopImmediatePropagation();
	}

	function concernsApp(event: Event): boolean {
		return on && event.target !== host;
	}

	function holdFromApp(event: Event) {
		if (concernsApp(event)) hold(event);
	}

	function onpointermove(event: PointerEvent) {
		if (concernsApp(event) && !draft && event.target instanceof Element) setTarget(event.target);
	}

	function onpointerdown(event: PointerEvent) {
		pressed = null;
		if (!concernsApp(event)) return;
		event.stopImmediatePropagation();
		if (event.button === 0 && event.isPrimary && !draft && event.target instanceof Element) {
			pressed = event.target;
		}
	}

	function onpointerup(event: PointerEvent) {
		const chosen = pressed;
		pressed = null;
		if (!concernsApp(event)) return;
		event.stopImmediatePropagation();
		if (chosen) void openEditor(chosen);
	}

	function ontouchstart(event: TouchEvent) {
		// Not prevented, so the page still scrolls.
		if (concernsApp(event)) event.stopImmediatePropagation();
	}

	function ontouchend(event: TouchEvent) {
		if (!concernsApp(event)) return;
		event.stopImmediatePropagation();
		// Stops the click that follows a tap, which would land on the editor. A scroll can't be stopped.
		if (event.cancelable) event.preventDefault();
	}

	function onkeydown(event: KeyboardEvent) {
		if (draft) {
			if (event.key === 'Escape' && !event.isComposing) {
				hold(event);
				closeEditor();
			}
			return;
		}

		const { altKey, shiftKey, ctrlKey, metaKey } = event;
		// Option changes the letter typed on a Mac, so match the physical key.
		if (event.code === 'KeyA' && altKey && shiftKey && !ctrlKey && !metaKey) {
			hold(event);
			if (!event.repeat) toggle();
			return;
		}

		if (!on || event.isComposing || altKey || shiftKey || ctrlKey || metaKey) return;

		if (event.key === 'Escape') {
			hold(event);
			toggle();
			return;
		}

		const focused = host.shadowRoot?.activeElement;
		if (focused && focused === manualField) return;

		if (event.key === 'Enter' && target && (!focused || focused === toggleButton)) {
			hold(event);
			if (!event.repeat) void openEditor(target);
		} else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
			hold(event);
			moveTarget(event.key);
		}
	}

	function onNoteKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) saveDraft();
	}
</script>

<svelte:window
	bind:innerWidth={viewportWidth}
	bind:innerHeight={viewportHeight}
	onkeydowncapture={onkeydown}
	onpointermovecapture={onpointermove}
	onpointerdowncapture={onpointerdown}
	onpointerupcapture={onpointerup}
	onpointercancelcapture={() => (pressed = null)}
	onmousedowncapture={holdFromApp}
	onmouseupcapture={holdFromApp}
	onclickcapture={holdFromApp}
	ondblclickcapture={holdFromApp}
	onauxclickcapture={holdFromApp}
	ontouchstartcapture={ontouchstart}
	ontouchendcapture={ontouchend}
/>

<section class="toolbar" aria-label="Annotate">
	{#if manualCopy !== undefined}
		<div class="manual">
			<label for="manual-copy">The browser blocked the clipboard. Copy this text by hand.</label>
			<textarea id="manual-copy" bind:this={manualField} readonly rows="6" value={manualCopy}
			></textarea>
			<button type="button" onclick={closeManualCopy}>Close</button>
		</div>
	{/if}

	{#if notes.length > 0}
		<ol bind:this={noteList}>
			{#each notes as note, index (note)}
				<li>
					<span class="note">
						<span class="note-text">{index + 1}. {note.note}</span>
						<span class="note-place">&lt;{note.tag}&gt; on {note.route}</span>
					</span>
					<button
						type="button"
						aria-label={`Delete note ${index + 1}: ${note.note}`}
						onclick={() => deleteNote(index)}>Delete</button
					>
				</li>
			{/each}
		</ol>
	{/if}

	<div class="actions">
		<button
			type="button"
			class="toggle"
			bind:this={toggleButton}
			aria-pressed={on}
			aria-keyshortcuts="Alt+Shift+A"
			title="Alt+Shift+A"
			onclick={toggle}>Annotate</button
		>
		<button type="button" disabled={notes.length === 0} onclick={copyNotes}>Copy</button>
		<button type="button" disabled={notes.length === 0} onclick={clearNotes}>Clear</button>
		<span class="status" role="status">
			{#key status}<span>{status.message}</span>{/key}
		</span>
	</div>

	{#if on}
		<p class="hint">Click an element, or use the arrow keys and Enter. Escape stops.</p>
	{/if}
</section>

<div class="outline" popover="manual" aria-hidden="true" bind:this={outline}>
	<div
		class="box"
		style:top="{box.top}px"
		style:left="{box.left}px"
		style:width="{box.width}px"
		style:height="{box.height}px"
	></div>
	<div
		class="label"
		style:top="{labelTop}px"
		style:left="{labelLeft}px"
		bind:offsetWidth={labelWidth}
		bind:offsetHeight={labelHeight}
	>
		{#if targetLabel}&lt;{targetLabel.tag}&gt; {targetLabel.place}{/if}
	</div>
</div>

<dialog bind:this={editor} aria-labelledby="editor-title" onclose={onEditorClose}>
	<label id="editor-title" for="note">
		Note on <code>&lt;{draft?.tag}&gt;</code>
		{#if draft?.text}<span class="quote">“{draft.text}”</span>{/if}
	</label>
	<textarea
		id="note"
		rows="4"
		bind:this={noteField}
		bind:value={draftText}
		onkeydown={onNoteKeydown}
		aria-describedby="editor-hint"
	></textarea>
	<div class="actions">
		<button type="button" class="primary" disabled={!draftText.trim()} onclick={saveDraft}
			>Save note</button
		>
		<button type="button" onclick={closeEditor}>Cancel</button>
		<span id="editor-hint" class="hint">Ctrl or ⌘ + Enter saves</span>
	</div>
</dialog>

<style>
	.toolbar,
	dialog,
	.label {
		box-sizing: border-box;
		color: #f4f4f5;
		background: #18181b;
		font:
			13px/1.4 system-ui,
			sans-serif;
	}

	.toolbar,
	dialog {
		border: 1px solid #71717a;
		border-radius: 10px;
		padding: 8px;
		box-shadow: 0 4px 16px rgb(0 0 0 / 0.3);
	}

	.toolbar {
		position: fixed;
		right: 16px;
		bottom: 16px;
		width: 340px;
		max-width: calc(100vw - 32px);
		max-height: calc(100vh - 32px);
		overflow: auto;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}

	button {
		min-height: 28px;
		padding: 2px 10px;
		border: 1px solid #71717a;
		border-radius: 6px;
		color: #f4f4f5;
		background: #27272a;
		font: inherit;
		cursor: pointer;
	}

	button:disabled {
		color: #a1a1aa;
		border-color: #3f3f46;
		cursor: not-allowed;
	}

	.toggle[aria-pressed='true'],
	.primary:not(:disabled) {
		color: #18181b;
		background: #fbbf24;
		border-color: #fbbf24;
	}

	@media (hover: hover) {
		button:hover:not(:disabled) {
			border-color: #f4f4f5;
		}
	}

	:focus-visible {
		outline: 2px solid #f4f4f5;
		outline-offset: 2px;
	}

	ol {
		display: grid;
		gap: 6px;
		max-height: 30vh;
		overflow: auto;
		margin: 0 0 8px;
		padding: 4px;
		list-style: none;
	}

	li {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.note {
		flex: 1;
		min-width: 0;
	}

	.note-text,
	.note-place {
		display: block;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.note-place,
	.hint {
		color: #d4d4d8;
		font-size: 12px;
	}

	p.hint {
		margin: 8px 0 0;
	}

	.manual {
		display: grid;
		justify-items: start;
		gap: 6px;
		margin-bottom: 8px;
	}

	textarea {
		display: block;
		box-sizing: border-box;
		width: 100%;
		padding: 6px 8px;
		border: 1px solid #a1a1aa;
		border-radius: 6px;
		color: #f4f4f5;
		background: #09090b;
		font:
			16px/1.4 system-ui,
			sans-serif;
	}

	.outline {
		position: fixed;
		inset: 0;
		width: auto;
		height: auto;
		margin: 0;
		padding: 0;
		border: 0;
		overflow: hidden;
		background: transparent;
		pointer-events: none;
	}

	.box {
		position: absolute;
		box-sizing: border-box;
		border: 2px solid #d97706;
		background: rgb(251 191 36 / 0.15);
	}

	.label {
		position: absolute;
		width: max-content;
		max-width: 100vw;
		padding: 2px 6px;
		overflow-wrap: anywhere;
		font-size: 12px;
	}

	dialog {
		width: 380px;
		max-width: calc(100vw - 32px);
		padding: 12px;
	}

	dialog::backdrop {
		background: rgb(0 0 0 / 0.2);
	}

	dialog label {
		display: block;
		margin-bottom: 8px;
		overflow-wrap: anywhere;
	}

	dialog .actions {
		margin-top: 8px;
	}

	.quote {
		color: #d4d4d8;
	}
</style>
