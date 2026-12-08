# data-reviver

Declarative rules for data parsed from JSON: transform **fields by name** and **objects by condition**.

```bash
npm i data-reviver
```

```ts
import dataReviver from 'data-reviver';

const reviver = dataReviver({
	rules: {
		created_at: value => new Date(value),       // a field, at any depth
		'id&route&ext': obj => new Image(obj),      // an object that has all three fields
		'type=video&size>=1000': obj => toVideo(obj) // an object matched by values
	},
	deep: true,
	skipNull: true
});

const data = reviver.parse(responseText);
```

The default export is a helper that creates a `Reviver`. Use the class directly if you prefer:

```ts
import { Reviver } from 'data-reviver';

const reviver = new Reviver({ rules: { created_at: value => new Date(value) } });
```

CommonJS works the same way: `require('data-reviver')` returns the helper, and every named export is also available on it (`require('data-reviver').Reviver`).

## How rules are applied

1. **Field rules** run inside `JSON.parse` for every key with that name, at any depth. The function receives `(value, key)`.
2. **Object rules** run after parsing, bottom-up. Matching rules are applied in order, each one receiving the previous result. If a rule returns something other than a plain object (a class instance, for example), the chain stops there.

Field rules always run **before** object rules, so object conditions see field values that have already been transformed.

## Shorthand: `rules`

A key without `& = ! < >` is a field rule. A key containing any of them is an object rule.

| Condition | Matches when |
| --- | --- |
| `a&b` | the object has both `a` and `b` |
| `a=1`, `a="1"`, `a=text`, `a=true`, `a=null` | `a` is strictly equal to the value; the value is parsed as JSON, otherwise taken as a string |
| `a!=1` | `a` exists and is not equal to the value |
| `a>1`, `a>=1`, `a<1`, `a<=1` | `a` exists and is a number satisfying the comparison |

Conditions are joined with `&`, and whitespace around operators is allowed: `id & size >= 100`.

## Explicit form: `fields` and `objects`

```ts
dataReviver({
	fields: {
		created_at: value => new Date(value)
	},
	objects: [
		{ when: 'route', revive: toImage },                     // a single field: checks it exists
		{ when: ['type=image', 'size>=100'], revive: toThumb }, // all conditions must match
		{ when: obj => obj.route?.endsWith('.svg'), revive: toSvg }
	]
});
```

- `fields` take precedence over field rules with the same name in `rules`.
- `objects` are applied after the object rules from `rules`, in array order.
- `objects` let you write things the shorthand can't: a check that a single field exists, and predicate functions.

## Options

| Option | Default | Description |
| --- | --- | --- |
| `rules` | — | Shorthand for field and object rules |
| `fields` | — | Field rules by key name |
| `objects` | — | Object rules: `{ when, revive }` |
| `native` | — | A standard `JSON.parse` reviver; called after the field rule for the same key |
| `deep` | `false` | Apply object rules at any depth. Without it, only the root and the items of a root array are checked |
| `maxDepth` | `100` | Maximum depth for object rules |
| `skipNull` | `false` | Don't call field rules for `null` / `undefined` |
| `onMaxDepth` | `console.warn` | Called once per pass when `maxDepth` is exceeded |

> Laravel API resources and paginators wrap results in `{ data: [...] }`, so you usually want `deep: true` for them.

## API

### `dataReviver(options?)` / `createReviver(options?)` / `new Reviver(options?)`

All three create a `Reviver`.

### `reviver.parse(text)`

Parses a JSON string and applies the rules.

### `reviver.prepare(data)`

Deep-copies `data` through JSON and applies the rules. The input is not modified.

### `reviver.revive(data)`

Applies the rules to already parsed data **in place**, without copying. Field rules behave exactly as they would in `JSON.parse`: returning `undefined` removes the property.

### `reviver.extend(options)`

Returns a new `Reviver` with additional rules and options. The original stays unchanged.

```ts
const base = dataReviver({ fields: { created_at: toDate } });
const withImages = base.extend({ objects: [{ when: 'id&route', revive: toImage }], deep: true });
```

### `reviver.fieldReviver`

A function you can pass to `JSON.parse` yourself. It runs the field stage only. It is `undefined` when there are no field rules and no `native`.

### `reviver.isEmpty`

`true` when there are no rules and no `native`.

### Helpers

- `isReviverLike(value)` checks for an object with `parse` and `prepare` methods. It doesn't use `instanceof`, so it works across duplicate copies of the package.
- `compileWhen(condition)` compiles a condition into a predicate.
- `compileCondition(expression)` compiles a single condition such as `size>=10`.
- `isConditionKey(key)` tells whether a `rules` key is an object rule.
- `isPlainObject(value)` checks for a plain object.

## Types

`ReviverOptions`, `ReviverRules`, `ReviverLike`, `ObjectRule`, `ObjectCondition`, `ObjectPredicate`, `ObjectReviver`, `FieldReviver`, `NativeReviver`, `JsonObject`.

`ReviverLike` is the minimal interface consumers depend on:

```ts
interface ReviverLike {
	parse<T = any>(text: string): T;
	prepare<T = any>(data: unknown): T;
}
```

## Usage with larapi

```ts
import API, { Reviver } from 'larapi';

// Shorthand in the config, as before
new API({
	host,
	dataReviver: { 'id&route': toImage },
	reviverDepth: true
});

// Or a ready-made instance, with every option available
new API({
	host,
	reviver: new Reviver({
		fields: { created_at: value => new Date(value) },
		objects: [{ when: 'id&route', revive: toImage }],
		skipNull: true,
		deep: true
	})
});
```

larapi accepts any `ReviverLike` in `config.reviver`. A plain function in `config.reviver` is still treated as a native `JSON.parse` reviver and disables `dataReviver`.

When the reviver is built from `dataReviver`, larapi compiles it once and reuses it until `reviver`, `dataReviver` or `reviverDepth` changes. Adding a key to the same `dataReviver` object is therefore not picked up. Replace the object, or set `reviverCache: false` to rebuild the reviver on every parse:

```ts
new API({ host, dataReviver: rules, reviverCache: false });

api.getConfig().reviverCache = false; // switch off at runtime
api.getConfig().reviverCache = true;  // and back on
```

A `Reviver` instance passed in `config.reviver` is always used as is, so `reviverCache` doesn't affect it. Within one instance, rules are compiled once in the constructor: create it once and reuse it rather than per response.

## License

MIT
