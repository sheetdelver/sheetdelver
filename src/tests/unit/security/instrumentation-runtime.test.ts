import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

// Compile the real hook and its dependencies using Next's Webpack. Type checking
// alone cannot detect Node built-ins leaking into Edge instrumentation.
export async function run(): Promise<void> {
    const { webpack } = createRequire(import.meta.url)('next/dist/compiled/webpack/webpack');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-instrumentation-runtime-'));
    try {
        for (const name of ['instrumentation', 'server/security/shellClientAddressStamp', 'server/security/shellClientAddress', 'server/security/adminNetwork']) {
            const source = fs.readFileSync(path.join(process.cwd(), 'src', `${name}.ts`), 'utf8');
            const output = path.join(root, `${name}.js`);
            fs.mkdirSync(path.dirname(output), { recursive: true });
            fs.writeFileSync(output, ts.transpileModule(source, { compilerOptions: {
                target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
            } }).outputText);
        }
        for (const runtime of ['edge', 'nodejs']) {
            const compiler = webpack({
                mode: 'development', devtool: false,
                target: runtime === 'edge' ? 'webworker' : 'node',
                entry: path.join(root, 'instrumentation.js'),
                output: { path: path.join(root, runtime), filename: 'instrumentation.js' },
                module: { rules: [{ test: /\.js$/, type: 'javascript/auto', resolve: { fullySpecified: false } }] },
                resolve: { alias: { '@server': path.join(root, 'server') } },
                plugins: [new webpack.DefinePlugin({ 'process.env.NEXT_RUNTIME': JSON.stringify(runtime) })],
            });
            await new Promise<void>((resolve, reject) => {
                compiler.run((error: Error | null, stats: { hasErrors(): boolean; toString(): string } | undefined) => {
                    compiler.close((closeError: Error | null) => {
                        if (error || closeError) return reject(error ?? closeError);
                        try {
                            assert.ok(stats && !stats.hasErrors(), `${runtime} instrumentation must compile: ${stats?.toString()}`);
                            resolve();
                        } catch (failure) { reject(failure); }
                    });
                });
            });
        }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
}

if (import.meta.url === `file://${process.argv[1]}`) {
    run().then(() => console.log('instrumentation-runtime.test.ts passed')).catch(error => { console.error(error); process.exitCode = 1; });
}
