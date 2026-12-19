/** What the server reads from the source and the docs pages show. */

export type Parameter = {
	name: string;
	type: string;
	isOptional: boolean;
	defaultValue?: string;
	description: string;
};

export type Signature = {
	code: string;
	description: string;
	parameters: Parameter[];
	returns: { type: string; description: string };
	examples: string[];
};

/** An export declared in the module, or a member of a class. A name can be a value and a type. */
export type Entry = {
	name: string;
	label: string;
	description: string;
	signatures: Signature[];
	type?: string;
	definition?: string;
	members: Entry[];
	examples: string[];
};

export type ReExport = {
	/** `*` for everything a package exports. */
	name: string;
	source: string;
	/** Where it is documented. Missing for an export of a package. */
	target?: { path: string; name?: string };
};

export type Prop = {
	name: string;
	type: string;
	defaultValue?: string;
	isRequired: boolean;
	isBindable: boolean;
	description: string;
};

export type ComponentDocs = {
	description: string;
	/** The `generics` attribute, such as `T extends string`. */
	generics?: string;
	props: Prop[];
	/** Types outside the project whose other props the component also takes. */
	inheritedFrom: string[];
};

export type ModuleDocs = {
	/** Relative to `src/lib`. */
	path: string;
	isServerOnly: boolean;
	syntaxError?: { message: string; line: number };
	component?: ComponentDocs;
	entries: Entry[];
	reExports: ReExport[];
};

export type ModuleSummary = {
	path: string;
	isComponent: boolean;
	isServerOnly: boolean;
	exportNames: string[];
};

/** The data of one docs page, which the server puts in its HTML. */
export type DocsPage =
	| { kind: 'index'; modules: ModuleSummary[] }
	| { kind: 'module'; docs: ModuleDocs; exampleSource?: string }
	| { kind: 'missing'; path: string };
