import { defineConfig } from 'tsup';

export default defineConfig({
	entry: ['src/index.ts'],
	format: ['cjs', 'esm'],
	dts: true,
	splitting: false,
	sourcemap: true,
	clean: true,
	name: 'data-reviver',
	platform: 'neutral',
	target: 'es2018',
	// CJS: require('data-reviver') возвращает функцию dataReviver,
	// именованные экспорты и .default доступны как её свойства.
	footer: ({ format }) =>
		format === 'cjs'
			? { js: 'module.exports = Object.assign(module.exports.default, module.exports);' }
			: {}
});
