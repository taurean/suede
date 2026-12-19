import type { DocsPage } from './model.ts';

export const DOCS_URL = '/dev/docs';

/** Sent to open pages after any change in `src`. */
export const CHANGE_EVENT = 'dev-docs:change';

const DATA_ID = 'dev-docs-page';

export function urlOf(path: string, exportName?: string): string {
	const page = `${DOCS_URL}/${path.split('/').map(encodeURIComponent).join('/')}`;
	return exportName ? `${page}#${encodeURIComponent(exportName)}` : page;
}

/** The HTML of a docs page: its data, and the script that shows it. */
export function shellOf(page: DocsPage): string {
	// An example's source can hold `</script>`.
	const data = JSON.stringify(page).replaceAll('<', '\\u003c');
	return `<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
	</head>
	<body>
		<script id="${DATA_ID}" type="application/json">${data}</script>
		<script type="module" src="/src/lib/dev/docs/client.svelte.ts"></script>
	</body>
</html>
`;
}

export function pageIn(document: Document): DocsPage {
	const data = document.getElementById(DATA_ID)?.textContent;
	if (!data) throw new Error(`${document.URL || 'The docs response'} has no #${DATA_ID}`);
	return JSON.parse(data);
}
