import { Reviver } from './Reviver';
import type { ReviverOptions } from './types';

/**
 * Создаёт Reviver. Экспорт пакета по умолчанию.
 *
 * @example
 * import dataReviver from 'data-reviver';
 * const reviver = dataReviver({ rules: { 'id&route': toImage }, deep: true });
 * reviver.parse(text);
 */
export function dataReviver(options?: ReviverOptions): Reviver {
	return new Reviver(options);
}

export default dataReviver;

export { Reviver, createReviver, isReviverLike, DEFAULT_MAX_DEPTH } from './Reviver';
export { compileCondition, compileWhen, isConditionKey, isPlainObject } from './conditions';
export type {
	JsonObject,
	NativeReviver,
	FieldReviver,
	ObjectReviver,
	ObjectPredicate,
	ObjectCondition,
	ObjectRule,
	ReviverRules,
	ReviverOptions,
	ReviverLike
} from './types';
