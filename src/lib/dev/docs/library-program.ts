import { join, sep } from 'node:path';
import ts from 'typescript';
import { scriptModule } from './svelte-source';

/** The files of `src/lib`, by absolute path. */
export type LibraryFiles = { list(): string[]; read(file: string): string | undefined };

/** Ends the name TypeScript knows a component's script by. `Foo.svelte.ts` may be a real file. */
const SCRIPT_SUFFIX = '.docs-script.ts';

const scriptName = (file: string) => (file.endsWith('.svelte') ? file + SCRIPT_SUFFIX : file);

/** The file on disk that a script known to TypeScript comes from. */
export const sourceName = (script: string) =>
	script.endsWith(SCRIPT_SUFFIX) ? script.slice(0, -SCRIPT_SUFFIX.length) : script;

function readCompilerOptions(root: string): ts.CompilerOptions {
	const file = join(root, 'tsconfig.json');
	const { config, error } = ts.readConfigFile(file, ts.sys.readFile);
	if (error) throw unreadable(error);
	const { options, errors } = ts.parseJsonConfigFileContent(config, ts.sys, root);
	if (errors.length > 0) throw unreadable(errors[0]);
	return options;

	function unreadable({ messageText }: ts.Diagnostic) {
		const reason = ts.flattenDiagnosticMessageText(messageText, ' ');
		return new Error(`The docs could not read ${file}: ${reason}`);
	}
}

/**
 * Type-checks `src/lib` with each component's script as a module. `program` is cheap until
 * `changed` reports a file, and then reads only that one again.
 */
export function createLibraryProgram(root: string, files: LibraryFiles) {
	const library = join(root, 'src/lib') + sep;
	const options = readCompilerOptions(root);
	const texts = new Map<string, string | undefined>();
	const versions = new Map<string, number>();
	let libraryFiles = new Set(files.list());
	let resolutions: ts.ModuleResolutionCache;
	resetResolutions();

	function resetResolutions() {
		resolutions = ts.createModuleResolutionCache(root, (name) => name, options);
	}

	function isProjectFile(file: string): boolean {
		return (
			file.startsWith(`${root}/`) &&
			!/\/(node_modules|\.svelte-kit)\//.test(file.slice(root.length))
		);
	}

	function fileExists(file: string): boolean {
		const source = sourceName(file);
		if (source !== file && !isProjectFile(source)) return false;
		return source.startsWith(library) ? libraryFiles.has(source) : ts.sys.fileExists(source);
	}

	function readFile(file: string): string | undefined {
		if (!texts.has(file)) {
			const source = sourceName(file);
			const text = source.startsWith(library) ? files.read(source) : ts.sys.readFile(source);
			texts.set(file, source === file || text === undefined ? text : scriptModule(text));
		}
		return texts.get(file);
	}

	const host: ts.LanguageServiceHost = {
		getCompilationSettings: () => options,
		getCurrentDirectory: () => root,
		getDefaultLibFileName: ts.getDefaultLibFilePath,
		getScriptFileNames: () => [
			...Array.from(libraryFiles)
				.filter((file) => /\.(ts|js|svelte)$/.test(file))
				.map(scriptName),
			...ts.sys.readDirectory(join(root, 'src'), ['.d.ts'])
		],
		getScriptVersion: (file) => String(versions.get(sourceName(file)) ?? 0),
		getScriptSnapshot(file) {
			const text = readFile(file);
			return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
		},
		fileExists,
		readFile,
		directoryExists: ts.sys.directoryExists,
		getDirectories: ts.sys.getDirectories,
		// pnpm links packages. Without their real paths, types that import each other are lost.
		realpath: ts.sys.realpath,
		resolveModuleNameLiterals(literals, importer, redirected, compilerOptions) {
			const resolve = (name: string) =>
				ts.resolveModuleName(name, importer, compilerOptions, host, resolutions, redirected);
			return literals.map(({ text }) => {
				const script = text.endsWith('.svelte') ? resolve(text + SCRIPT_SUFFIX) : undefined;
				return script?.resolvedModule ? script : resolve(text);
			});
		}
	};
	const service = ts.createLanguageService(host);

	return {
		isProjectFile,
		files: () => [...libraryFiles],
		program(): ts.Program {
			const program = service.getProgram();
			if (!program) throw new Error(`TypeScript made no program for ${library}`);
			return program;
		},
		scriptOf: (program: ts.Program, file: string) => program.getSourceFile(scriptName(file)),
		changed(file: string) {
			texts.delete(scriptName(file));
			versions.set(file, (versions.get(file) ?? 0) + 1);
			libraryFiles = new Set(files.list());
			resetResolutions();
		}
	};
}
