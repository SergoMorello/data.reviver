import { compileWhen, isConditionKey, isPlainObject } from './conditions';
import type {
	FieldReviver,
	JsonObject,
	NativeReviver,
	ObjectPredicate,
	ObjectReviver,
	ReviverLike,
	ReviverOptions
} from './types';

export const DEFAULT_MAX_DEPTH = 100;

type CompiledObjectRule = {
	test: ObjectPredicate;
	revive: ObjectReviver;
};

const defaultOnMaxDepth = (maxDepth: number) => {
	console.warn(
		`[data-reviver] max depth exceeded: ${maxDepth}. ` +
		`Deeper values are returned without processing.`
	);
};

/**
 * Преобразует данные из JSON по правилам:
 * сначала правила полей (по имени ключа, на любой глубине),
 * затем правила объектов (по условиям, снизу вверх).
 */
export class Reviver implements ReviverLike {
	private readonly options: Readonly<ReviverOptions>;
	private readonly fields: Map<string, FieldReviver>;
	private readonly objects: CompiledObjectRule[];
	private readonly fieldStage?: NativeReviver;

	constructor(options: ReviverOptions = {}) {
		this.options = { ...options };
		this.fields = new Map();
		this.objects = [];

		for (const [rawKey, fn] of Object.entries(options.rules ?? {})) {
			if (typeof fn !== 'function') {
				continue;
			}

			const key = rawKey.trim();

			if (!key) {
				throw new Error('Reviver key must not be empty');
			}

			if (isConditionKey(key)) {
				this.objects.push({ test: compileWhen(key), revive: fn as ObjectReviver });
			} else {
				this.fields.set(key, fn as FieldReviver);
			}
		}

		for (const [key, fn] of Object.entries(options.fields ?? {})) {
			if (typeof fn === 'function') {
				this.fields.set(key, fn);
			}
		}

		for (const rule of options.objects ?? []) {
			this.objects.push({ test: compileWhen(rule.when), revive: rule.revive });
		}

		this.fieldStage = this.createFieldStage();
	}

	/** Разбирает JSON-строку и применяет правила. */
	public parse<T = any>(text: string): T {
		const data = this.fieldStage ? JSON.parse(text, this.fieldStage) : JSON.parse(text);

		return this.applyObjects(data) as T;
	}

	/** Делает глубокую копию данных через JSON и применяет правила. Исходные данные не меняются. */
	public prepare<T = any>(data: unknown): T {
		const text = JSON.stringify(data);

		return (text === undefined ? undefined : this.parse(text)) as T;
	}

	/**
	 * Применяет правила к уже разобранным данным без копирования.
	 * Мутирует переданные массивы и объекты.
	 */
	public revive<T = any>(data: unknown): T {
		const result = this.fieldStage ? walkFields(data, this.fieldStage) : data;

		return this.applyObjects(result) as T;
	}

	/** Новый Reviver с дополнительными правилами и опциями. Текущий не меняется. */
	public extend(options: ReviverOptions = {}): Reviver {
		return new Reviver({
			...this.options,
			...options,
			rules: { ...this.options.rules, ...options.rules },
			fields: { ...this.options.fields, ...options.fields },
			objects: [...(this.options.objects ?? []), ...(options.objects ?? [])]
		});
	}

	/** Есть ли хоть одно правило или native reviver. */
	public get isEmpty(): boolean {
		return !this.fieldStage && this.objects.length === 0;
	}

	/** Функция для передачи в JSON.parse; выполняет только этап правил полей. */
	public get fieldReviver(): NativeReviver | undefined {
		return this.fieldStage;
	}

	private createFieldStage(): NativeReviver | undefined {
		const fields = this.fields;
		const native = this.options.native;
		const skipNull = !!this.options.skipNull;

		if (fields.size === 0 && typeof native !== 'function') {
			return undefined;
		}

		return function (this: any, key: string, value: any) {
			const fn = fields.get(key);

			if (fn && !(skipNull && value == null)) {
				value = fn(value, key);
			}

			return native ? native.call(this, key, value) : value;
		};
	}

	private applyObjects(value: unknown): unknown {
		const rules = this.objects;

		if (rules.length === 0) {
			return value;
		}

		const shallow = !this.options.deep;
		const maxDepth = this.options.maxDepth ?? DEFAULT_MAX_DEPTH;
		const onMaxDepth = this.options.onMaxDepth ?? defaultOnMaxDepth;
		const visited = new WeakMap<object, unknown>();
		let depthReported = false;

		const visit = (current: unknown, depth: number): unknown => {
			if (current === null || typeof current !== 'object') {
				return current;
			}

			if (visited.has(current)) {
				return visited.get(current);
			}

			const isArray = Array.isArray(current);

			if (!isArray && !isPlainObject(current)) {
				return current;
			}

			if (depth > maxDepth) {
				if (!depthReported) {
					depthReported = true;
					onMaxDepth(maxDepth);
				}

				return current;
			}

			visited.set(current, current);

			if (isArray) {
				// В поверхностном режиме обходим только корневой массив.
				if (!shallow || depth === 0) {
					for (let i = 0; i < current.length; i++) {
						current[i] = visit(current[i], depth + 1);
					}
				}

				return current;
			}

			const object = current as JsonObject;

			if (!shallow) {
				for (const key of Object.keys(object)) {
					object[key] = visit(object[key], depth + 1);
				}
			}

			let result: unknown = object;

			for (const rule of rules) {
				if (!isPlainObject(result)) {
					break;
				}

				if (rule.test(result)) {
					result = rule.revive(result);
				}
			}

			visited.set(current, result);

			return result;
		};

		return visit(value, 0);
	}
}

/** Обход как у JSON.parse: снизу вверх, `this` — владелец ключа, `undefined` удаляет свойство. */
const walkFields = (data: unknown, fn: NativeReviver): unknown => {
	const internalize = (holder: JsonObject, key: string): unknown => {
		const value = holder[key];

		if (Array.isArray(value)) {
			for (let i = 0; i < value.length; i++) {
				const next = internalize(value, String(i));

				if (next === undefined) {
					delete value[i];
				} else {
					value[i] = next;
				}
			}
		} else if (isPlainObject(value)) {
			for (const childKey of Object.keys(value)) {
				const next = internalize(value, childKey);

				if (next === undefined) {
					delete value[childKey];
				} else {
					value[childKey] = next;
				}
			}
		}

		return fn.call(holder, key, value);
	};

	return internalize({ '': data }, '');
};

/** Создаёт Reviver. То же, что `new Reviver(options)`. */
export const createReviver = (options?: ReviverOptions): Reviver => new Reviver(options);

/** Проверяет, подходит ли значение под ReviverLike (без instanceof — работает между копиями пакета). */
export const isReviverLike = (value: unknown): value is ReviverLike =>
	value !== null &&
	typeof value === 'object' &&
	typeof (value as ReviverLike).parse === 'function' &&
	typeof (value as ReviverLike).prepare === 'function';
