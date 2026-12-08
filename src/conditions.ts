import type { JsonObject, ObjectCondition, ObjectPredicate } from './types';

const OPERATOR_CHARS = /[&=!<>]/;

export const hasOwn = (value: object, key: string): boolean =>
	Object.prototype.hasOwnProperty.call(value, key);

export const isPlainObject = (value: unknown): value is JsonObject => {
	if (value === null || typeof value !== 'object') {
		return false;
	}

	const prototype = Object.getPrototypeOf(value);

	return prototype === Object.prototype || prototype === null;
};

/** Является ли ключ краткой записи условием на объект. */
export const isConditionKey = (key: string): boolean => OPERATOR_CHARS.test(key);

const parseConditionValue = (value: string): unknown => {
	try {
		return JSON.parse(value);
	} catch {
		return value;
	}
};

/** Компилирует одно условие: `key`, `key=value`, `key!=value`, `key>1`, `key>=1`, `key<1`, `key<=1`. */
export const compileCondition = (expression: string): ObjectPredicate => {
	const match = expression.match(/^([^\s=!<>&]+)\s*(>=|<=|!=|=|>|<)\s*(.*)$/);

	if (!match) {
		if (!expression || /[\s=!<>&]/.test(expression)) {
			throw new Error(`Invalid reviver condition: "${expression}"`);
		}

		return value => hasOwn(value, expression);
	}

	const [, key, operator, rawValue] = match;
	const expected = parseConditionValue(rawValue.trim());

	if (operator === '=') {
		return value => hasOwn(value, key) && value[key] === expected;
	}

	if (operator === '!=') {
		return value => hasOwn(value, key) && value[key] !== expected;
	}

	if (typeof expected !== 'number' || !Number.isFinite(expected)) {
		throw new Error(`Operator "${operator}" requires a number: "${expression}"`);
	}

	let compare: (actual: number) => boolean;

	switch (operator) {
		case '>':
			compare = actual => actual > expected;
			break;
		case '>=':
			compare = actual => actual >= expected;
			break;
		case '<':
			compare = actual => actual < expected;
			break;
		case '<=':
			compare = actual => actual <= expected;
			break;
		default:
			throw new Error(`Unknown operator: "${operator}"`);
	}

	return value => {
		if (!hasOwn(value, key)) {
			return false;
		}

		const actual = value[key];

		return typeof actual === 'number' && compare(actual);
	};
};

/** Компилирует условие правила объекта в предикат. */
export const compileWhen = (when: ObjectCondition): ObjectPredicate => {
	if (typeof when === 'function') {
		return when;
	}

	const parts: string[] = [];

	for (const group of Array.isArray(when) ? when : [when]) {
		for (const part of group.split('&')) {
			parts.push(part.trim());
		}
	}

	if (parts.length === 0) {
		throw new Error('Reviver condition must not be empty');
	}

	const predicates = parts.map(compileCondition);

	if (predicates.length === 1) {
		return predicates[0];
	}

	return value => predicates.every(predicate => predicate(value));
};
