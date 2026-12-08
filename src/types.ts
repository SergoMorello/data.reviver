/** Простой объект из JSON. */
export type JsonObject = Record<string, any>;

/** Сигнатура стандартного reviver из JSON.parse. */
export type NativeReviver = (this: any, key: string, value: any) => any;

/** Преобразует значение поля с определённым именем. */
export type FieldReviver = (value: any, key: string) => any;

/** Преобразует объект, подошедший под условие. */
export type ObjectReviver = (value: JsonObject) => unknown;

/** Условие на объект в виде функции. */
export type ObjectPredicate = (value: JsonObject) => boolean;

/**
 * Условие на объект:
 * - строка: `'id&route'`, `'type=image&size>=100'`, `'route'` (поле есть);
 * - массив строк: все должны выполниться;
 * - функция-предикат.
 */
export type ObjectCondition = string | string[] | ObjectPredicate;

export type ObjectRule = {
	when: ObjectCondition;
	revive: ObjectReviver;
};

/**
 * Краткая запись правил:
 * - ключ без `& = ! < >` — правило поля по имени;
 * - ключ с ними — правило объекта по условию.
 */
export type ReviverRules = Record<string, FieldReviver | ObjectReviver>;

export type ReviverOptions = {
	/** Краткая запись правил полей и объектов. */
	rules?: ReviverRules;
	/** Правила полей по имени. Имеют приоритет над `rules`. */
	fields?: Record<string, FieldReviver>;
	/** Правила объектов. Применяются после правил из `rules`, по порядку. */
	objects?: ObjectRule[];
	/** Стандартный reviver; вызывается после правила поля. */
	native?: NativeReviver;
	/** Применять правила объектов на любой глубине. По умолчанию только корень и элементы корневого массива. */
	deep?: boolean;
	/** Предельная глубина обхода правил объектов. По умолчанию 100. */
	maxDepth?: number;
	/** Не вызывать правила полей для `null` и `undefined`. */
	skipNull?: boolean;
	/** Вызывается один раз за проход, если достигнута `maxDepth`. По умолчанию — console.warn. */
	onMaxDepth?: (maxDepth: number) => void;
};

/** Минимальный интерфейс, на который может опираться внешний код вместо класса Reviver. */
export interface ReviverLike {
	parse<T = any>(text: string): T;
	prepare<T = any>(data: unknown): T;
}
