import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { generateModuleUIRegistry, watchModuleUIRegistry } from '../../../scripts/module-ui-registry';

export async function run(): Promise<void> {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-ui-discovery-'));
    const local = path.join(root, 'local');
    const managed = path.join(root, '.managed');
    const data = path.join(root, 'data');
    const registry = path.join(managed, 'module-ui-registry.ts');
    const fixture = (id: string) => {
        fs.mkdirSync(path.join(local, id, 'module'), { recursive: true });
        fs.writeFileSync(path.join(local, id, 'module/ui.js'), 'export default {};');
        fs.writeFileSync(path.join(local, id, 'module/logic.js'), 'export default {};');
        fs.writeFileSync(path.join(local, id, 'info.json'), JSON.stringify({ id, title: id, manifest: { ui: 'module/ui.js', logic: 'module/logic.js' } }));
    };
    const read = () => fs.readFileSync(registry, 'utf8');
    const waitFor = async (condition: () => boolean) => {
        const deadline = Date.now() + 3000;
        while (!condition()) {
            assert.ok(Date.now() < deadline, 'manager refresh must reconcile directory changes');
            await new Promise(resolve => setTimeout(resolve, 25));
        }
    };
    let stop: (() => void) | undefined;
    try {
        fixture('old-name');
        generateModuleUIRegistry(managed, local, data);
        assert.ok(read().includes('module/ui.js'), 'declared exact extensions must not resolve to an adjacent file');
        const modified = fs.statSync(registry).mtimeMs;
        stop = watchModuleUIRegistry(managed, local, data, 20);
        fs.renameSync(path.join(local, 'old-name'), path.join(local, 'new-name'));
        await waitFor(() => !read().includes('old-name'));
        assert.ok(!read().includes('new-name'), 'a directory rename cannot invent manifest identity');
        fixture('new-name'); // Correct the manifest to match the renamed checkout.
        await waitFor(() => read().includes('new-name'));
        // A manifest filename must remain data, even with JS/HTML delimiters.
        fixture('quoted');
        const unusual = 'module/";globalThis.registryInjected=true;`<script>\u2028\u2029.js';
        fs.renameSync(path.join(local, 'quoted/module/ui.js'), path.join(local, 'quoted', unusual));
        fs.writeFileSync(path.join(local, 'quoted/info.json'), JSON.stringify({
            id: 'quoted', title: 'Quoted', manifest: { ui: unusual, logic: 'module/logic.js' },
        }));
        generateModuleUIRegistry(managed, local, data);
        assert.ok(!read().includes('<script>'));
        assert.ok(!/[\u2028\u2029]/.test(read()));
        const source = ts.createSourceFile('registry.ts', read(), ts.ScriptTarget.Latest, true);
        const imports: string[] = [];
        const visit = (node: ts.Node) => {
            if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
                assert.equal(node.arguments.length, 1);
                assert.ok(ts.isStringLiteral(node.arguments[0]), 'import paths must remain string literals');
                imports.push(node.arguments[0].text);
            }
            ts.forEachChild(node, visit);
        };
        visit(source);
        assert.ok(imports.includes(`../local/quoted/${unusual}`), 'escaping must preserve the exact source path');
        assert.equal(source.statements.length, 2, 'filenames cannot inject statements');
        // Recompile the generated graph with Next's actual Webpack after rename.
        // A stale literal import is a build error even when it is never called.
        const { webpack } = createRequire(import.meta.url)('next/dist/compiled/webpack/webpack');
        const entry = path.join(managed, 'registry.js');
        fs.writeFileSync(entry, ts.transpileModule(read(), { compilerOptions: {
            target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
        } }).outputText);
        const compiler = webpack({ mode: 'development', target: 'web', devtool: false,
            module: { rules: [{ test: /\.js$/, type: 'javascript/auto', resolve: { fullySpecified: false } }] },
            entry, output: { path: path.join(root, 'out'), filename: 'bundle.js' },
        });
        await new Promise<void>((resolve, reject) => compiler.run((error: Error | null, stats: { hasErrors(): boolean; toString(): string }) => {
            compiler.close((closeError: Error | null) => {
                if (error || closeError) return reject(error ?? closeError);
                if (!stats || stats.hasErrors()) return reject(new Error(stats?.toString() ?? 'No compilation result'));
                resolve();
            });
        }));
        fs.rmSync(local, { recursive: true });
        await waitFor(() => !read().includes('new-name'));
        fixture('restored');
        await waitFor(() => read().includes('restored'));
        fs.unlinkSync(path.join(local, 'restored/module/logic.js'));
        await waitFor(() => !read().includes('restored'));
        fixture('restored');
        await waitFor(() => read().includes('restored'));
        const info = JSON.parse(fs.readFileSync(path.join(local, 'restored/info.json'), 'utf8'));
        fs.renameSync(path.join(local, 'restored/module/ui.js'), path.join(local, 'restored/module/custom.js'));
        info.manifest.ui = 'module/custom.js';
        fs.writeFileSync(path.join(local, 'restored/info.json'), JSON.stringify(info));
        await waitFor(() => read().includes('module/custom'));
        const stable = fs.statSync(registry).mtimeMs;
        fs.writeFileSync(path.join(local, 'restored/module/custom.js'), 'export default { changed: true };');
        await new Promise(resolve => setTimeout(resolve, 80));
        assert.equal(fs.statSync(registry).mtimeMs, stable, 'source edits belong to Next, not registry refresh');
        assert.equal(generateModuleUIRegistry(managed, local, data), false, 'unchanged imports do not trigger HMR');
        assert.ok(stable >= modified);
        stop(); stop = undefined;
        fixture('after-stop');
        await new Promise(resolve => setTimeout(resolve, 80));
        assert.ok(!read().includes('after-stop'), 'manager shutdown cancels refresh');
    } finally {
        stop?.();
        fs.rmSync(root, { recursive: true, force: true });
    }
}
if (import.meta.url === `file://${process.argv[1]}`) {
    run().then(() => console.log('module-ui-registry PASS')).catch(error => { console.error(error); process.exitCode = 1; });
}
