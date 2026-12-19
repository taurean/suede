import { describe, expect, it } from 'vitest';
import { parseProse } from './prose';

describe('parseProse', () => {
	it('joins wrapped lines into paragraphs', () => {
		expect(parseProse('One line\nwrapped.\n\nTwo.')).toEqual([
			{ kind: 'paragraph', text: 'One line wrapped.' },
			{ kind: 'paragraph', text: 'Two.' }
		]);
	});

	it('keeps lists and code, as in a Svelte @component comment', () => {
		const text = `Usage:
- first
  wrapped
* second

\`\`\`svelte
<Card>
	- not a list
</Card>
\`\`\`
After.`;

		expect(parseProse(text)).toEqual([
			{ kind: 'paragraph', text: 'Usage:' },
			{ kind: 'list', items: ['first wrapped', 'second'] },
			{ kind: 'code', text: '<Card>\n\t- not a list\n</Card>' },
			{ kind: 'paragraph', text: 'After.' }
		]);
	});

	it('gives nothing for an empty description', () => {
		expect(parseProse('')).toEqual([]);
	});
});
