import dataReviver, { Reviver, createReviver, isReviverLike, compileCondition, compileWhen } from '../src';

const mark = (obj: any) => ({ ...obj, revived: true });
const image = { id: 1, route: '/a', ext: 'png' };

describe('field rules', () => {
	test('apply to the field at any depth', () => {
		const reviver = new Reviver({ rules: { created_at: (v: string) => `date:${v}` } });

		const data = reviver.parse(JSON.stringify({
			created_at: 'a',
			items: [{ created_at: 'b', nested: { created_at: 'c' } }]
		}));

		expect(data.created_at).toBe('date:a');
		expect(data.items[0].created_at).toBe('date:b');
		expect(data.items[0].nested.created_at).toBe('date:c');
	});

	test('leave fields with other names untouched', () => {
		const fn = jest.fn((v: any) => v);
		const reviver = new Reviver({ rules: { image: fn } });

		expect(reviver.parse('{"title":"x","id":1}')).toEqual({ title: 'x', id: 1 });
		expect(fn).not.toHaveBeenCalled();
	});

	test('receive the key name as the second argument', () => {
		const fn = jest.fn((v: any) => v);
		new Reviver({ fields: { name: fn } }).parse('{"name":"bob"}');

		expect(fn).toHaveBeenCalledWith('bob', 'name');
	});

	test('Object.prototype keys are not treated as rules', () => {
		const reviver = new Reviver({ rules: { name: (v: string) => v.toUpperCase() } });
		const json = '{"constructor":1,"toString":"x","valueOf":[1],"hasOwnProperty":null,"name":"a"}';

		expect(reviver.parse(json)).toEqual({
			constructor: 1,
			toString: 'x',
			valueOf: [1],
			hasOwnProperty: null,
			name: 'A'
		});
	});

	test('fields take precedence over rules', () => {
		const reviver = new Reviver({
			rules: { name: () => 'rules' },
			fields: { name: () => 'fields' }
		});

		expect(reviver.parse('{"name":"x"}')).toEqual({ name: 'fields' });
	});

	test('skipNull skips null values', () => {
		const fn = jest.fn((v: any) => `date:${v}`);
		const reviver = new Reviver({ fields: { created_at: fn }, skipNull: true });

		expect(reviver.parse('{"created_at":null}')).toEqual({ created_at: null });
		expect(reviver.parse('{"created_at":"a"}')).toEqual({ created_at: 'date:a' });
		expect(fn).toHaveBeenCalledTimes(1);
	});

	test('without skipNull, null is passed to the rule', () => {
		const reviver = new Reviver({ fields: { a: (v: any) => v === null ? 'was-null' : v } });

		expect(reviver.parse('{"a":null}')).toEqual({ a: 'was-null' });
	});

	test('keys are trimmed, non-functions are skipped, an empty key throws', () => {
		expect(new Reviver({ rules: { '  name  ': (v: string) => v.toUpperCase() } }).parse('{"name":"a"}')).toEqual({ name: 'A' });
		expect(new Reviver({ rules: { name: 'nope' as any } }).parse('{"name":"a"}')).toEqual({ name: 'a' });
		expect(() => new Reviver({ rules: { '  ': (v: any) => v } })).toThrow('must not be empty');
	});
});

describe('conditions', () => {
	const matches = (when: string, value: object) => compileWhen(when)(value as any);

	test('field presence', () => {
		expect(matches('route', image)).toBe(true);
		expect(matches('id&route&ext', image)).toBe(true);
		expect(matches('id&route&size', image)).toBe(false);
	});

	test('= compares strictly, including type', () => {
		expect(matches('type=1', { type: 1 })).toBe(true);
		expect(matches('type=1', { type: '1' })).toBe(false);
		expect(matches('type="1"', { type: '1' })).toBe(true);
		expect(matches('type=image', { type: 'image' })).toBe(true);
		expect(matches('active=true', { active: true })).toBe(true);
		expect(matches('deleted_at=null', { deleted_at: null })).toBe(true);
		expect(matches('deleted_at=null', {})).toBe(false);
	});

	test('!= requires the field to exist', () => {
		expect(matches('status!=1', { status: 2 })).toBe(true);
		expect(matches('status!=1', { status: 1 })).toBe(false);
		expect(matches('status!=1', {})).toBe(false);
	});

	test.each([
		['size>10', 11, true],
		['size>10', 10, false],
		['size>=10', 10, true],
		['size<10', 9, true],
		['size<10', 10, false],
		['size<=10', 10, true],
		['size>-1.5', 0, true]
	])('%s with size=%p', (when, size, expected) => {
		expect(matches(when, { size })).toBe(expected);
	});

	test('numeric operators do not match non-numeric values', () => {
		expect(matches('size>1', { size: '5' })).toBe(false);
		expect(matches('size>1', {})).toBe(false);
	});

	test('whitespace, combinations and condition arrays', () => {
		expect(matches('id & size >= 10', { id: 1, size: 10 })).toBe(true);

		const when = ['type=image', 'size>=100&ext!=gif'];
		const test = compileWhen(when);

		expect(test({ type: 'image', size: 100, ext: 'png' })).toBe(true);
		expect(test({ type: 'image', size: 100, ext: 'gif' })).toBe(false);
		expect(test({ type: 'image', size: 99, ext: 'png' })).toBe(false);
	});

	test('invalid conditions throw', () => {
		expect(() => compileCondition('size>abc')).toThrow('requires a number');
		expect(() => compileWhen('a&')).toThrow('Invalid reviver condition');
		expect(() => compileWhen('a b=1')).toThrow('Invalid reviver condition');
		expect(() => compileWhen('')).toThrow('Invalid reviver condition');
		expect(() => compileWhen([])).toThrow('must not be empty');
	});
});

describe('object rules', () => {
	test('in the rules shorthand', () => {
		const reviver = new Reviver({ rules: { 'id&route&ext': mark } });

		expect(reviver.prepare(image).revived).toBe(true);
		expect(reviver.prepare({ id: 1, route: '/a' }).revived).toBeUndefined();
	});

	test('objects: a single field name checks that it exists', () => {
		const reviver = new Reviver({ objects: [{ when: 'route', revive: mark }] });

		expect(reviver.prepare(image).revived).toBe(true);
		expect(reviver.prepare({ id: 1 }).revived).toBeUndefined();
	});

	test('objects: a predicate function', () => {
		const reviver = new Reviver({
			objects: [{ when: obj => typeof obj.route === 'string' && obj.route.endsWith('.png'), revive: mark }]
		});

		expect(reviver.prepare({ route: '/a.png' }).revived).toBe(true);
		expect(reviver.prepare({ route: '/a.jpg' }).revived).toBeUndefined();
	});

	test('rules come first, then objects, chained', () => {
		const reviver = new Reviver({
			rules: { 'id&route': (obj: any) => ({ ...obj, order: ['rules'] }) },
			objects: [{ when: 'order', revive: (obj: any) => ({ ...obj, order: [...obj.order, 'objects'] }) }]
		});

		expect(reviver.prepare(image).order).toEqual(['rules', 'objects']);
	});

	test('the chain stops when the result is not a plain object', () => {
		class Image {
			constructor(public src: string) {}
		}

		const second = jest.fn(mark);
		const reviver = new Reviver({
			objects: [
				{ when: 'id&route', revive: obj => new Image(obj.route) },
				{ when: 'id', revive: second }
			]
		});

		expect(reviver.prepare(image)).toBeInstanceOf(Image);
		expect(second).not.toHaveBeenCalled();
	});

	test('field rules run before object rules', () => {
		const reviver = new Reviver({
			rules: {
				status: (v: number) => (v === 1 ? 'active' : 'other'),
				'id&status=1': mark,
				'id&status="active"': (obj: any) => ({ ...obj, byRevivedValue: true })
			}
		});

		const data = reviver.prepare({ id: 1, status: 1 });

		expect(data.status).toBe('active');
		expect(data.revived).toBeUndefined();
		expect(data.byRevivedValue).toBe(true);
	});
});

describe('traversal', () => {
	const rules = { 'id&route': mark };

	test('shallow mode: the root and root array items, nothing deeper', () => {
		const reviver = new Reviver({ rules });
		const data = reviver.prepare([image, { nested: image }, [image]]);

		expect(data[0].revived).toBe(true);
		expect(data[1].nested.revived).toBeUndefined();
		expect(data[2][0].revived).toBeUndefined();
		expect(reviver.prepare({ data: [image] }).data[0].revived).toBeUndefined();
	});

	test('deep mode: nested objects and arrays', () => {
		const reviver = new Reviver({ rules, deep: true });
		const data = reviver.prepare({ data: [image, { nested: image }, [image]], meta: {} });

		expect(data.data[0].revived).toBe(true);
		expect(data.data[1].nested.revived).toBe(true);
		expect(data.data[2][0].revived).toBe(true);
		expect(data.meta.revived).toBeUndefined();
	});

	test('deep mode goes bottom-up', () => {
		const reviver = new Reviver({
			deep: true,
			rules: {
				...rules,
				'images&id': (obj: any) => ({ ...obj, allRevived: obj.images.every((i: any) => i.revived) })
			}
		});

		expect(reviver.prepare({ id: 10, images: [image, image] }).allRevived).toBe(true);
	});

	const nest = (levels: number) => {
		let deep: any = { ...image };

		for (let i = 0; i < levels; i++) {
			deep = { child: deep };
		}

		return deep;
	};

	test('maxDepth and onMaxDepth', () => {
		const onMaxDepth = jest.fn();
		const reviver = new Reviver({ rules, deep: true, maxDepth: 3, onMaxDepth });

		const shallow = reviver.prepare(nest(3));
		expect(shallow.child.child.child.revived).toBe(true);
		expect(onMaxDepth).not.toHaveBeenCalled();

		const deep = reviver.prepare(nest(5));
		expect(deep.child.child.child.child.child.revived).toBeUndefined();
		expect(onMaxDepth).toHaveBeenCalledTimes(1);
		expect(onMaxDepth).toHaveBeenCalledWith(3);
	});

	test('warns via console.warn by default', () => {
		const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

		new Reviver({ rules, deep: true }).prepare(nest(150));

		expect(warn).toHaveBeenCalledTimes(1);
		warn.mockRestore();
	});
});

describe('parse / prepare / revive', () => {
	const options = {
		rules: {
			created_at: (v: string) => `date:${v}`,
			'id&route': mark
		},
		deep: true
	};
	const source = () => ({ items: [{ ...image, created_at: 'x' }], created_at: 'y' });

	test('prepare copies the data and leaves the input unchanged', () => {
		const input = source();
		const data = new Reviver(options).prepare(input);

		expect(data.items[0].revived).toBe(true);
		expect(input.items[0]).not.toHaveProperty('revived');
		expect(input.created_at).toBe('y');
	});

	test('revive gives the same result as parse, in place', () => {
		const reviver = new Reviver(options);
		const input = source();
		const revived = reviver.revive(input);

		expect(revived).toEqual(reviver.parse(JSON.stringify(source())));
		expect(revived).toBe(input);
		expect(input.created_at).toBe('date:y');
	});

	test('revive matches JSON.parse: undefined removes the property', () => {
		const reviver = new Reviver({ fields: { secret: () => undefined } });

		expect(reviver.revive({ a: 1, secret: 'x' })).toEqual({ a: 1 });
		expect(reviver.parse('{"a":1,"secret":"x"}')).toEqual({ a: 1 });
	});

	test('prepare(undefined) returns undefined', () => {
		expect(new Reviver(options).prepare(undefined)).toBeUndefined();
	});

	test('data is unchanged without rules', () => {
		const reviver = new Reviver();

		expect(reviver.isEmpty).toBe(true);
		expect(reviver.fieldReviver).toBeUndefined();
		expect(reviver.prepare({ a: [1, { b: 2 }] })).toEqual({ a: [1, { b: 2 }] });
	});
});

describe('native reviver', () => {
	test('runs after the field rule, with this = the key holder', () => {
		const holders: any[] = [];
		const reviver = new Reviver({
			fields: { a: (v: number) => v + 1 },
			native(key, value) {
				if (key === 'a') {
					holders.push(this);
					return value * 10;
				}
				return value;
			}
		});

		expect(reviver.parse('{"a":1,"b":2}')).toEqual({ a: 20, b: 2 });
		expect(holders[0]).toHaveProperty('b', 2);
	});

	test('works together with object rules', () => {
		const reviver = new Reviver({
			native: (key, value) => (key === 'id' ? Number(value) : value),
			rules: { 'id=1': mark }
		});

		expect(reviver.parse('{"id":"1"}')).toEqual({ id: 1, revived: true });
	});

	test('fieldReviver can be passed to JSON.parse directly', () => {
		const reviver = new Reviver({ fields: { a: (v: number) => v * 2 } });

		expect(JSON.parse('{"a":2}', reviver.fieldReviver)).toEqual({ a: 4 });
	});
});

describe('extend and helpers', () => {
	test('extend adds rules and leaves the original instance unchanged', () => {
		const base = new Reviver({ fields: { a: () => 'base' }, objects: [{ when: 'id', revive: mark }] });
		const extended = base.extend({
			fields: { b: () => 'ext' },
			objects: [{ when: 'revived', revive: (obj: any) => ({ ...obj, second: true }) }],
			deep: true
		});

		expect(base.prepare({ id: 1, a: 1, b: 1 })).toEqual({ id: 1, a: 'base', b: 1, revived: true });
		expect(extended.prepare({ id: 1, a: 1, b: 1 })).toEqual({ id: 1, a: 'base', b: 'ext', revived: true, second: true });
		expect(extended.prepare({ x: { id: 1 } }).x.revived).toBe(true);
	});

	test('createReviver and isReviverLike', () => {
		const reviver = createReviver({ rules: { a: () => 1 } });

		expect(reviver).toBeInstanceOf(Reviver);
		expect(isReviverLike(reviver)).toBe(true);
		expect(isReviverLike({ parse: () => 1, prepare: () => 1 })).toBe(true);
		expect(isReviverLike((key: string, value: any) => value)).toBe(false);
		expect(isReviverLike(null)).toBe(false);
	});
});

describe('default export', () => {
	test('dataReviver creates a Reviver with the given options', () => {
		const reviver = dataReviver({ rules: { 'id&route': mark }, deep: true });

		expect(reviver).toBeInstanceOf(Reviver);
		expect(reviver.prepare({ data: [image] }).data[0].revived).toBe(true);
	});

	test('without options it creates an empty Reviver', () => {
		expect(dataReviver().isEmpty).toBe(true);
	});
});
