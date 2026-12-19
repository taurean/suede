import ts from 'typescript';
import type { Entry, Parameter, Signature } from './model';

type Documented = Pick<ts.Symbol, 'getDocumentationComment' | 'getJsDocTags'>;

const FORMAT =
	ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;

/** A type as text. One that is optional can be left out, so its `undefined` says nothing. */
export function typeText(
	checker: ts.TypeChecker,
	type: ts.Type,
	at: ts.Node,
	isOptional: boolean
): string {
	const text = checker.typeToString(type, at, FORMAT);
	if (!isOptional || !type.isUnion()) return text;
	const defined = type.types.filter(({ flags }) => !(flags & ts.TypeFlags.Undefined));
	// Alone, a function type needs no parentheses.
	if (defined.length === 1) return checker.typeToString(defined[0], at, FORMAT);
	return text.replace(/ \| undefined$/, '');
}

/** JSDoc text. `{@link Name}` becomes its name. */
function plainText(parts: ts.SymbolDisplayPart[] | undefined): string {
	return (parts ?? [])
		.filter(({ kind }) => kind !== 'link')
		.map(({ text }) => text)
		.join('')
		.trim();
}

export function describeDocs(checker: ts.TypeChecker, documented: Documented) {
	const tags = documented.getJsDocTags(checker);
	const textsOf = (...names: string[]) =>
		tags.filter(({ name }) => names.includes(name)).map(({ text }) => plainText(text));
	return {
		description: plainText(documented.getDocumentationComment(checker)),
		returns: textsOf('returns', 'return').join('\n'),
		examples: textsOf('example').map((example) =>
			example.replace(/^```\w*\n([\s\S]*?)\n?```$/, '$1')
		),
		params: tags
			.filter(({ name }) => name === 'param')
			.map(({ text = [] }) => {
				const name = text.find(({ kind }) => kind === 'parameterName')?.text ?? '';
				const description = plainText(text).slice(name.length).trim();
				return { name, description: description.replace(/^-\s*/, '') };
			})
	};
}

type Docs = ReturnType<typeof describeDocs>;

function describeParameters(
	checker: ts.TypeChecker,
	signature: ts.Signature,
	docs: Docs,
	at: ts.Node
): Parameter[] {
	const topLevelDocs = docs.params.filter(({ name }) => !name.includes('.'));

	return signature.getParameters().flatMap((symbol, index): Parameter[] => {
		const declaration = symbol.valueDeclaration;
		const type = checker.getTypeOfSymbolAtLocation(symbol, at);
		const written = declaration && ts.isParameter(declaration) ? declaration : undefined;
		const pattern =
			written && ts.isObjectBindingPattern(written.name) ? written.name.elements : undefined;
		const propertyNames = pattern?.map(({ name, propertyName }) =>
			(propertyName ?? name).getText()
		);

		const isOptional = written ? checker.isOptionalParameter(written) : false;

		const parameter: Parameter = {
			name: propertyNames
				? `{ ${propertyNames.join(', ')} }`
				: `${written?.dotDotDotToken ? '...' : ''}${symbol.name}`,
			type: typeText(checker, type, at, isOptional),
			isOptional,
			defaultValue: written?.initializer?.getText(),
			// The name in the JSDoc of a destructured parameter is the author's own, so go by order.
			description:
				(propertyNames
					? topLevelDocs[index]
					: topLevelDocs.find(({ name }) => name === symbol.name)
				)?.description ?? ''
		};

		const documentedName = propertyNames ? topLevelDocs[index]?.name : symbol.name;
		const propertyDocs = new Map(
			docs.params
				.filter(({ name }) => name.startsWith(`${documentedName}.`))
				.map(({ name, description }) => [name.slice(`${documentedName}.`.length), description])
		);
		const properties = (propertyNames ?? [...propertyDocs.keys()]).flatMap((name): Parameter[] => {
			const property = checker.getPropertyOfType(checker.getNonNullableType(type), name);
			if (!property) return [];
			const defaultValue = pattern
				?.find((element) => (element.propertyName ?? element.name).getText() === name)
				?.initializer?.getText();
			const isOptional = Boolean(property.flags & ts.SymbolFlags.Optional);
			const propertyType = checker.getTypeOfSymbolAtLocation(property, at);
			return [
				{
					name: propertyNames ? name : `${symbol.name}.${name}`,
					type: typeText(checker, propertyType, at, isOptional),
					isOptional,
					defaultValue,
					description: propertyDocs.get(name) ?? describeDocs(checker, property).description
				}
			];
		});
		return [parameter, ...properties];
	});
}

function describeSignature(
	checker: ts.TypeChecker,
	name: string,
	signature: ts.Signature,
	documented: Documented,
	at: ts.Node
): Signature {
	const docs = describeDocs(checker, documented);
	return {
		code: name + checker.signatureToString(signature, at, FORMAT),
		description: docs.description,
		parameters: describeParameters(checker, signature, docs, at),
		returns: {
			type: checker.typeToString(signature.getReturnType(), at, FORMAT),
			description: docs.returns
		},
		examples: docs.examples
	};
}

/** The source of a declaration, without the indentation of the block it is in. */
function writtenSource(node: ts.Node, end = node.getEnd()): string {
	const { text } = node.getSourceFile();
	const start = node.getStart();
	const lineStart = text.lastIndexOf('\n', start - 1) + 1;
	const indentation = /^\s*/.exec(text.slice(lineStart, start))![0];
	return text.slice(start, end).trimEnd().replaceAll(`\n${indentation}`, '\n');
}

function isPublic(symbol: ts.Symbol): boolean {
	return (symbol.declarations ?? []).every(
		(node) =>
			!(
				ts.getCombinedModifierFlags(node) &
				(ts.ModifierFlags.Private | ts.ModifierFlags.Protected)
			) && !(ts.isClassElement(node) && node.name && ts.isPrivateIdentifier(node.name))
	);
}

function describeMembers(checker: ts.TypeChecker, symbol: ts.Symbol, at: ts.Node): Entry[] {
	const constructors = checker
		.getTypeOfSymbolAtLocation(symbol, at)
		.getConstructSignatures()
		.filter(
			({ declaration }) =>
				!declaration ||
				!(
					ts.getCombinedModifierFlags(declaration) &
					(ts.ModifierFlags.Private | ts.ModifierFlags.Protected)
				)
		);
	const constructorName = `new ${symbol.name}`;
	const construct: Entry = {
		name: constructorName,
		label: 'constructor',
		description: '',
		signatures: constructors.map((signature) =>
			describeSignature(checker, constructorName, signature, signature, at)
		),
		members: [],
		examples: []
	};
	const membersOf = (table: ts.SymbolTable | undefined, prefix = '') =>
		[...(table?.values() ?? [])]
			.filter(({ flags }) => flags & (ts.SymbolFlags.ClassMember & ~ts.SymbolFlags.Prototype))
			.filter((member) => !(member.flags & ts.SymbolFlags.Prototype) && isPublic(member))
			.map((member) => {
				const described = describeEntry(checker, member, member.name, at);
				const label = member.flags & ts.SymbolFlags.Method ? 'method' : 'property';
				return { ...described, label: prefix + label };
			});

	return [
		...(constructors.length > 0 ? [construct] : []),
		...membersOf(symbol.members),
		...membersOf(symbol.exports, 'static ')
	];
}

function labelOf(symbol: ts.Symbol, isFunction: boolean): string {
	const { flags } = symbol;
	if (flags & ts.SymbolFlags.Class) return 'class';
	if (isFunction) return 'function';
	if (flags & ts.SymbolFlags.Enum) return 'enum';
	if (flags & ts.SymbolFlags.Variable) {
		const isConstant = symbol.declarations?.some(
			(node) => ts.getCombinedNodeFlags(node) & ts.NodeFlags.Const
		);
		return isConstant ? 'constant' : 'variable';
	}
	if (flags & ts.SymbolFlags.Interface) return 'interface';
	if (flags & ts.SymbolFlags.TypeAlias) return 'type';
	if (flags & ts.SymbolFlags.NamespaceModule) return 'namespace';
	return 'constant';
}

function definitionOf(symbol: ts.Symbol): string | undefined {
	const definitions = (symbol.declarations ?? []).flatMap((node) => {
		if (ts.isClassDeclaration(node)) {
			const heritage = node.heritageClauses?.at(-1) ?? node.typeParameters?.at(-1) ?? node.name;
			const bodyStart = node.getSourceFile().text.indexOf('{', heritage?.getEnd());
			return [writtenSource(node, bodyStart)];
		}
		const isType =
			ts.isInterfaceDeclaration(node) ||
			ts.isTypeAliasDeclaration(node) ||
			ts.isEnumDeclaration(node) ||
			ts.isModuleDeclaration(node);
		return isType ? [writtenSource(node)] : [];
	});
	return definitions.length > 0 ? definitions.join('\n\n') : undefined;
}

/** Documents a symbol under the name it is exported or known by. */
export function describeEntry(
	checker: ts.TypeChecker,
	symbol: ts.Symbol,
	name: string,
	at: ts.Node
): Entry {
	const { SymbolFlags } = ts;
	const isClass = Boolean(symbol.flags & SymbolFlags.Class);
	const hasValue = Boolean(symbol.flags & SymbolFlags.Value) && !isClass;
	const type = hasValue ? checker.getTypeOfSymbolAtLocation(symbol, at) : undefined;
	const callSignatures =
		type && checker.getPropertiesOfType(type).length === 0 ? type.getCallSignatures() : [];
	const isFunction = callSignatures.length > 0;
	// Each overload has its own JSDoc. The JSDoc of a constant that holds a function is its own.
	const isDeclaredFunction = symbol.flags & (SymbolFlags.Function | SymbolFlags.Method);
	const docs = describeDocs(checker, symbol);
	const isOwnType = symbol.flags & (SymbolFlags.Enum | SymbolFlags.NamespaceModule);

	return {
		name,
		label: labelOf(symbol, isFunction),
		description: isFunction ? '' : docs.description,
		signatures: callSignatures.map((signature) =>
			describeSignature(checker, name, signature, isDeclaredFunction ? signature : symbol, at)
		),
		type: type && !isFunction && !isOwnType ? checker.typeToString(type, at, FORMAT) : undefined,
		definition: definitionOf(symbol),
		members: isClass ? describeMembers(checker, symbol, at) : [],
		examples: isFunction ? [] : docs.examples
	};
}
