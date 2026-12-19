import ts from 'typescript';

/** Comments and the document head first, so that a script inside one is not taken for code. */
const TOP_LEVEL_TAGS =
	/<!--[\s\S]*?-->|<svelte:head[\s\S]*?<\/svelte:head>|(<script(?:"[^"]*"|'[^']*'|[^>"'])*>)([\s\S]*?)<\/script>/g;

const COMPONENT_COMMENT = /<!--\s*@component\b([\s\S]*?)-->/;

/** The `$props()` declaration of a component's script. */
export function findProps(script: ts.SourceFile): ts.VariableDeclaration | undefined {
	return script.statements
		.filter(ts.isVariableStatement)
		.flatMap(({ declarationList }) => [...declarationList.declarations])
		.find(
			({ initializer }) =>
				initializer &&
				ts.isCallExpression(initializer) &&
				ts.isIdentifier(initializer.expression) &&
				initializer.expression.text === '$props'
		);
}

function parseScript(code: string): ts.SourceFile {
	return ts.createSourceFile('script.ts', code, ts.ScriptTarget.Latest);
}

export function typeParameterNames(generics: string): string[] {
	const [statement] = parseScript(`type Generics<${generics}> = 0`).statements;
	return ts.isTypeAliasDeclaration(statement)
		? (statement.typeParameters ?? []).map(({ name }) => name.text)
		: [];
}

export function genericsOf(source: string): string | undefined {
	for (const [, tag] of source.matchAll(TOP_LEVEL_TAGS)) {
		const generics = /\sgenerics=(?:"([^"]*)"|'([^']*)')/.exec(tag ?? '');
		if (generics) return generics[1] ?? generics[2];
	}
}

export function componentComment(source: string): string {
	return COMPONENT_COMMENT.exec(source)?.[1].trim() ?? '';
}

const blank = (text: string) => text.replace(/[^\r\n]/g, ' ');

/**
 * A component's scripts as one TypeScript module, with every character where it is in the Svelte
 * file. What has no place in the file goes after its end: a default export, so that other files
 * can import the component, and the `generics`, which Svelte declares outside the script.
 */
export function scriptModule(source: string): string {
	let script = '';
	let copied = 0;
	for (const { 0: match, 1: tag, 2: body, index } of source.matchAll(TOP_LEVEL_TAGS)) {
		if (tag === undefined) continue;
		const start = index + tag.length;
		// Ends the last statement, or the next script could continue it.
		script += `${blank(source.slice(copied, start))}${body};`;
		copied = start + body.length + 1;
		script += blank(source.slice(copied, index + match.length));
		copied = index + match.length;
	}
	script += blank(source.slice(copied));

	const parsed = parseScript(script);
	const propsType = findProps(parsed)?.type?.getText(parsed) ?? '{}';
	const generics = typeParameterNames(genericsOf(source) ?? '');
	return [
		script,
		...generics.map((name) => `interface ${name} {}`),
		`export default null! as import('svelte').Component<${propsType}>;`
	].join('\n');
}
