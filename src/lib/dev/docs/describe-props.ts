import ts from 'typescript';
import { describeDocs, typeText } from './describe-entry';
import type { Prop } from './model';
import { findProps } from './svelte-source';

type PropsDocs = { props: Prop[]; inheritedFrom: string[] };

type Destructured = { defaultValue?: string; isBindable: boolean };

type Context = {
	checker: ts.TypeChecker;
	isProjectFile(file: string): boolean;
	/** Names the `generics` attribute declares. */
	generics: string[];
};

function destructuredProps(declaration: ts.VariableDeclaration): Map<string, Destructured> {
	if (!ts.isObjectBindingPattern(declaration.name)) return new Map();
	return new Map(
		declaration.name.elements
			.filter(({ dotDotDotToken }) => !dotDotDotToken)
			.map(({ propertyName, name, initializer }): [string, Destructured] => {
				const key = propertyName ?? name;
				const prop = ts.isStringLiteralLike(key) ? key.text : key.getText();
				if (!isBindable(initializer)) {
					return [prop, { defaultValue: initializer?.getText(), isBindable: false }];
				}
				return [prop, { defaultValue: initializer.arguments[0]?.getText(), isBindable: true }];
			})
	);
}

function isBindable(initializer: ts.Expression | undefined): initializer is ts.CallExpression {
	return (
		initializer !== undefined &&
		ts.isCallExpression(initializer) &&
		initializer.expression.getText() === '$bindable'
	);
}

/** Whether a type was written with one of the component's own type parameters. */
function mentions(node: ts.Node, names: string[]): boolean {
	if (ts.isIdentifier(node)) return names.includes(node.text);
	return ts.forEachChild(node, (child) => mentions(child, names)) ?? false;
}

/** The names of the packages' types in `node`, looking through the project's own types. */
function externalTypes(node: ts.Node, { checker, isProjectFile }: Context): string[] {
	const names = new Set<string>();
	const visited = new Set<ts.Node>();

	function visit(node: ts.Node) {
		if (visited.has(node)) return;
		visited.add(node);

		if (ts.isIntersectionTypeNode(node) || ts.isUnionTypeNode(node)) {
			node.types.forEach(visit);
		} else if (ts.isParenthesizedTypeNode(node)) {
			visit(node.type);
		} else if (ts.isTypeReferenceNode(node) || ts.isExpressionWithTypeArguments(node)) {
			visitReference(node);
		}
	}

	function visitReference(node: ts.TypeReferenceNode | ts.ExpressionWithTypeArguments) {
		let symbol = checker.getSymbolAtLocation(
			ts.isTypeReferenceNode(node) ? node.typeName : node.expression
		);
		if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
		const declarations = symbol?.declarations ?? [];
		const isBuiltIn = declarations.some((declaration) =>
			/\/typescript\/lib\/lib\.[^/]*\.d\.ts$/.test(declaration.getSourceFile().fileName)
		);
		const isProjects = declarations.some((declaration) =>
			isProjectFile(declaration.getSourceFile().fileName)
		);
		if (!isBuiltIn && !isProjects) {
			names.add(node.getText());
			return;
		}
		// `Omit<Attributes, 'type'>`, or a helper like it in the project.
		node.typeArguments?.forEach(visit);
		for (const declaration of declarations) {
			if (ts.isTypeAliasDeclaration(declaration)) visit(declaration.type);
			if (ts.isInterfaceDeclaration(declaration)) {
				declaration.heritageClauses?.flatMap(({ types }) => [...types]).forEach(visit);
			}
		}
	}

	visit(node);
	return [...names];
}

export function describeProps(script: ts.SourceFile, context: Context): PropsDocs {
	const { checker, isProjectFile, generics } = context;
	const declaration = findProps(script);
	if (!declaration) return { props: [], inheritedFrom: [] };

	const destructured = destructuredProps(declaration);
	const type = checker.getTypeAtLocation(declaration.type ?? declaration.name);
	const variants = type.isUnion() ? type.types : [type];
	const declared = new Map<string, ts.Symbol[]>();
	for (const variant of variants) {
		for (const symbol of checker.getPropertiesOfType(variant)) {
			declared.set(symbol.name, [...(declared.get(symbol.name) ?? []), symbol]);
		}
	}

	// A mapped type such as `Record<'a' | 'b', string>` gives props with no declaration.
	const isInherited = (symbols: ts.Symbol[]) =>
		symbols.every(
			({ declarations }) =>
				declarations?.length &&
				declarations.every((node) => !isProjectFile(node.getSourceFile().fileName))
		);
	const own = [...declared].filter(([, symbols]) => !isInherited(symbols)).map(([name]) => name);
	const listed = new Set([...destructured.keys(), ...own]);

	const isOptional = ({ flags }: ts.Symbol) => Boolean(flags & ts.SymbolFlags.Optional);
	const writtenType = (symbol: ts.Symbol): string => {
		const annotation = symbol.declarations?.find(ts.isPropertySignature)?.type;
		const isOwnGeneric = annotation?.getSourceFile() === script && mentions(annotation, generics);
		return isOwnGeneric
			? annotation.getText()
			: typeText(
					checker,
					checker.getTypeOfSymbolAtLocation(symbol, script),
					script,
					isOptional(symbol)
				);
	};

	const props = Array.from(listed, (name): Prop => {
		const symbols = declared.get(name) ?? [];
		return {
			name,
			type: [...new Set(symbols.map(writtenType))].join(' | ') || 'any',
			defaultValue: destructured.get(name)?.defaultValue,
			isRequired: symbols.length === variants.length && !symbols.some(isOptional),
			isBindable: destructured.get(name)?.isBindable ?? false,
			description:
				symbols.map((symbol) => describeDocs(checker, symbol).description).find(Boolean) ?? ''
		};
	});

	const hasMore = [...declared.keys()].some((name) => !listed.has(name));
	return {
		props,
		inheritedFrom: declaration.type && hasMore ? externalTypes(declaration.type, context) : []
	};
}
