const ts = require( 'typescript' );
const { pathToFileURL } = require( 'node:url' );

module.exports = {
	process( sourceText, sourcePath ) {
		const patched = sourceText.replace(
			/\bimport\.meta\.url\b/g,
			JSON.stringify( pathToFileURL( sourcePath ).href ),
		);
		const result = ts.transpileModule( patched, {
			fileName        : sourcePath,
			compilerOptions : {
				module          : ts.ModuleKind.CommonJS,
				target          : ts.ScriptTarget.ES2021,
				esModuleInterop : true,
				allowJs         : true,
			},
		});
		return { code : result.outputText };
	},
};
