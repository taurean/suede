import '../../../app.css';
import { showDocs } from './live-docs.svelte';
import { CHANGE_EVENT, pageIn } from './shell';

const refresh = showDocs(document.body, pageIn(document));
import.meta.hot?.on(CHANGE_EVENT, refresh);
