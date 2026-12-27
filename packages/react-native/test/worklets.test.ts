// Old plugins of Worklets declare what a worklet captures inside its body, after its default values are read:
// (a = lens.value) => ... throws "lens is not defined" on the UI thread. No test sees it, as they do not use the plugin.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** These make a worklet of the function they get, even without the directive. */
const HOOKS = ['useAnimatedStyle', 'useAnimatedProps', 'useDerivedValue', 'useAnimatedReaction', 'useFrameCallback', 'withTiming', 'withSpring', 'runOnUI', 'scheduleOnUI'];

const isWorklet = (node: ts.SignatureDeclaration & { body?: ts.Node }) => {
  const first = node.body && ts.isBlock(node.body) ? node.body.statements[0] : undefined;
  if (first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === 'worklet') return true;
  const call = node.parent;
  return ts.isCallExpression(call) && ts.isIdentifier(call.expression) && HOOKS.includes(call.expression.text);
};

/** How many worklets a file has, and the default values in their parameters, also inside a pattern. */
function check(name: string, code: string) {
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  let worklets = 0;
  const defaults = (node: ts.Node): void => {
    if ((ts.isParameter(node) || ts.isBindingElement(node)) && node.initializer) {
      found.push(`${name}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText()}`);
    } else ts.forEachChild(node, defaults);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && isWorklet(node)) {
      worklets++;
      node.parameters.forEach(defaults);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return { worklets, found };
}

describe('worklets', () => {
  // The ones of the fold run on the UI thread too.
  it.each(['../src', '../../fold/src'])('have no default values in their parameters: %s', (path) => {
    const folder = join(import.meta.dirname, path);
    const all = readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.tsx?$/.test(name))
      .map((name) => check(name, readFileSync(join(folder, name), 'utf8')));
    expect(all.flatMap((file) => file.found)).toEqual([]);
    expect(all.reduce((sum, file) => sum + file.worklets, 0)).toBeGreaterThan(2);
  });
  it('are found in every form', () => {
    const { worklets, found } = check('a.ts', `
      const a = (x: number, from = lens.value) => { 'worklet'; };
      function b({ y = top }: P) { 'worklet'; }
      useAnimatedStyle((z = side) => ({}));
      const plain = (w = 1) => w;
    `);
    expect(worklets).toBe(3);
    expect(found).toEqual(['a.ts:2 from = lens.value', 'a.ts:3 y = top', 'a.ts:4 z = side']);
  });
});
