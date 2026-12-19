export type Block =
	| { kind: 'paragraph'; text: string }
	| { kind: 'list'; items: string[] }
	| { kind: 'code'; text: string };

/** Reads the markdown that JSDoc and `@component` comments use: paragraphs, lists and fences. */
export function parseProse(text: string): Block[] {
	const blocks: Block[] = [];
	// With a group, `split` gives the code of every fence at the odd places.
	text.split(/^```.*\n([\s\S]*?)\n?^```$/m).forEach((part, index) => {
		if (index % 2 === 1) {
			blocks.push({ kind: 'code', text: part });
			return;
		}
		let open: Block | undefined;
		for (const line of part.split('\n')) {
			const content = line.trim();
			const item = /^[-*] (.*)/.exec(content)?.[1];
			if (!content) {
				open = undefined;
			} else if (item !== undefined) {
				if (open?.kind !== 'list') blocks.push((open = { kind: 'list', items: [] }));
				open.items.push(item);
			} else if (open?.kind === 'list') {
				open.items.push(`${open.items.pop()} ${content}`);
			} else if (open?.kind === 'paragraph') {
				open.text += ` ${content}`;
			} else {
				blocks.push((open = { kind: 'paragraph', text: content }));
			}
		}
	});
	return blocks;
}
