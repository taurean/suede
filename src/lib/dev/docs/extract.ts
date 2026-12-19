import { join, relative } from 'node:path';
import { parse } from 'svelte/compiler';
import ts from 'typescript';
import { describeEntry } from './describe-entry';
import { describeProps } from './describe-props';
import { createLibraryProgram, sourceName, type LibraryFiles } from './library-program';
import type { ComponentDocs, Entry, ModuleDocs, ReExport } from './model';
import { componentComment, genericsOf, typeParameterNames } from './svelte-source';

const NOT_DOCUMENTED = /^dev\/|\.d\.ts$|\.(test|spec)\.[jt]s$|\.example\.svelte$/;

function isDocumented(path: string): boolean {
	return /\.(ts|js|svelte)$/.test(path) && !NOT_DOCUMENTED.test(path);
}

/** SvelteKit's rule for modules that the browser must not import. */
function isServerOnly(path: string): boolean {
	return /\/server\/|[/.]server\.[^/]+$/.test(`/${path}`);
}

function svelteSyntaxError(source: string): ModuleDocs['syntaxError'] {
	try {
		parse(source, { modern: true });
	} catch (error) {
		const { message, start } = error as Error & { start?: { line: number } };
		return { message: message.split('\n')[0], line: start?.line ?? 1 };
	}
}

function scriptSyntaxError(program: ts.Program, script: ts.SourceFile): ModuleDocs['syntaxError'] {
	const [error] = program.getSyntacticDiagnostics(script);
	return (
		error && {
			message: ts.flattenDiagnosticMessageText(error.messageText, ' '),
			line: script.getLineAndCharacterOfPosition(error.start).line + 1
		}
	);
}

/** The module an exported name is imported or exported from, as written. */
function writtenSpecifier(checker: ts.TypeChecker, alias: ts.Symbol): string | undefined {
	const declaration = alias.declarations?.[0];
	const statement = ts.findAncestor(
		declaration,
		(node) => ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
	);
	if (statement?.moduleSpecifier) return (statement.moduleSpecifier as ts.StringLiteral).text;
	if (!declaration || !ts.isExportSpecifier(declaration)) return;
	const local = checker.getExportSpecifierLocalTargetSymbol(declaration);
	return local && writtenSpecifier(checker, local);
}

/** Documents the modules of `src/lib` from their source, without running any of it. */
export function createExtractor(root: string, files: LibraryFiles) {
	const library = createLibraryProgram(root, files);
	const pathOf = (file: string) => relative(join(root, 'src/lib'), file);
	let cached: ModuleDocs[] | undefined;

	function extract(): ModuleDocs[] {
		const program = library.program();
		const checker = program.getTypeChecker();
		const paths = library.files().map(pathOf).filter(isDocumented).sort();

		const exportsOf = (script: ts.SourceFile): ts.Symbol[] => {
			const module = checker.getSymbolAtLocation(script);
			const position = ({ declarations }: ts.Symbol) => {
				const own = declarations?.find((node) => node.getSourceFile() === script);
				return own?.pos ?? script.end;
			};
			return module
				? checker.getExportsOfModule(module).sort((a, b) => position(a) - position(b))
				: [];
		};
		const resolve = (symbol: ts.Symbol) =>
			symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;

		function targetOf(symbol: ts.Symbol, script: ts.SourceFile): ReExport['target'] {
			const path = pathOf(sourceName(script.fileName));
			if (!paths.includes(path)) return;
			const name = exportsOf(script).find((candidate) => resolve(candidate) === symbol)?.name;
			const isPage = name === undefined || (name === 'default' && path.endsWith('.svelte'));
			return isPage ? { path } : { path, name };
		}

		function describeExports(script: ts.SourceFile) {
			const entries: Entry[] = [];
			const reExports: ReExport[] = [];
			const module = checker.getSymbolAtLocation(script);

			for (const node of script.statements) {
				if (!ts.isExportDeclaration(node) || node.exportClause || !node.moduleSpecifier) continue;
				const from = checker.getSymbolAtLocation(node.moduleSpecifier)?.valueDeclaration;
				if (from && library.isProjectFile(from.getSourceFile().fileName)) continue;
				reExports.push({ name: '*', source: (node.moduleSpecifier as ts.StringLiteral).text });
			}

			for (const symbol of exportsOf(script)) {
				const resolved = resolve(symbol);
				const declaredIn = resolved.declarations?.[0].getSourceFile();
				const isOwn = module?.exports?.has(symbol.escapedName);

				if (declaredIn && library.isProjectFile(declaredIn.fileName)) {
					const target = declaredIn === script ? undefined : targetOf(resolved, declaredIn);
					if (target) {
						const source = writtenSpecifier(checker, symbol) ?? target.path;
						reExports.push({ name: symbol.name, source, target });
					} else {
						entries.push(describeEntry(checker, resolved, symbol.name, script));
					}
				} else if (isOwn) {
					reExports.push({
						name: symbol.name,
						source: writtenSpecifier(checker, symbol) ?? 'an unknown module'
					});
				}
			}
			return { entries, reExports };
		}

		function describeComponent(source: string, script: ts.SourceFile): ComponentDocs {
			const generics = genericsOf(source);
			return {
				description: componentComment(source),
				generics,
				...describeProps(script, {
					checker,
					isProjectFile: library.isProjectFile,
					generics: typeParameterNames(generics ?? '')
				})
			};
		}

		return paths.flatMap((path): ModuleDocs[] => {
			const file = join(root, 'src/lib', path);
			const script = library.scriptOf(program, file);
			const source = files.read(file);
			// Deleted since it was listed. Its own change event follows.
			if (!script || source === undefined) return [];

			const isComponent = path.endsWith('.svelte');
			const syntaxError = isComponent
				? svelteSyntaxError(source)
				: scriptSyntaxError(program, script);
			const { entries, reExports } = describeExports(script);
			if (!isComponent && !syntaxError && entries.length + reExports.length === 0) return [];
			return [
				{
					path,
					isServerOnly: isServerOnly(path),
					syntaxError,
					component: isComponent ? describeComponent(source, script) : undefined,
					entries: isComponent ? entries.filter(({ name }) => name !== 'default') : entries,
					reExports
				}
			];
		});
	}

	return {
		modules: () => (cached ??= extract()),
		changed(file: string) {
			cached = undefined;
			library.changed(file);
		}
	};
}
